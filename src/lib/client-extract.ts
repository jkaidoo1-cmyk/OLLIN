/**
 * Browser-side preparation of uploaded study material.
 *
 * The host caps every request body at 4.5 MB, so a large file cannot travel to
 * the server as base64. Instead we read the text here, in the browser, and send
 * only the text. Photos and scanned PDF pages are drawn onto a canvas and sent
 * as one small JPEG that the vision model can read.
 */

import { isNetworkError } from "./client-errors";

/** Shown when the file reader itself could not load over the network. */
const READER_NETWORK_MESSAGE =
  "Could not load the file reader. Check your connection and try again.";

/** Errors that mean the reader script or worker did not arrive. */
function isReaderLoadError(err: unknown): boolean {
  if (isNetworkError(err)) return true;
  const msg = err instanceof Error ? err.message.toLowerCase() : "";
  return (
    msg.includes("dynamically imported") || // Chrome, Firefox
    msg.includes("importing a module script") || // Safari
    msg.includes("fake worker") || // pdf.js worker load
    (msg.includes("failed to load") && msg.includes("worker")) ||
    msg.includes("chunkloaderror") ||
    msg.includes("loading chunk")
  );
}

/** Longest text we send. A few hundred thousand characters is far more than
 *  the generator reads, and keeps the request body well under the host limit. */
const MAX_TEXT_CHARS = 300_000;
/** Decoded size limit for a file that still has to be sent as-is (base64). */
const MAX_DIRECT_UPLOAD_BYTES = 3 * 1024 * 1024;
/** Decoded size limit for a JPEG we build here. Base64 grows it by a third, so
 *  2.5 MB of image becomes about 3.4 MB of request body. */
const MAX_IMAGE_BYTES = 2_500_000;
/** How many scanned PDF pages are sent as images. */
const SCAN_PAGE_LIMIT = 4;
const SCAN_PAGE_WIDTH = 1000;

export type PreparedUpload =
  | { kind: "text"; text: string; note?: string }
  | { kind: "file"; base64: string; type: string; note?: string };

const EXT_MIME: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  doc: "application/msword",
  txt: "text/plain",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  heic: "image/heic",
};

function extOf(name: string): string {
  return name.split(".").pop()?.toLowerCase() || "";
}

function truncateText(text: string): { text: string; note?: string } {
  if (text.length <= MAX_TEXT_CHARS) return { text };
  return {
    text: text.slice(0, MAX_TEXT_CHARS),
    note: `This file is long. Only the first part was used — that is plenty for making questions.`,
  };
}

async function toBase64(file: File): Promise<string> {
  const reader = new FileReader();
  return new Promise<string>((resolve, reject) => {
    reader.onload = () => {
      const result = String(reader.result || "");
      resolve(result.split(",")[1] || "");
    };
    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.readAsDataURL(file);
  });
}

/** Prepare one upload for the generate endpoint. */
export async function prepareUpload(file: File): Promise<PreparedUpload> {
  try {
    return await prepareUploadInner(file);
  } catch (err) {
    // A script or worker that failed to download is a connection problem, not
    // a problem with the file itself.
    if (isReaderLoadError(err)) throw new Error(READER_NETWORK_MESSAGE);
    throw err;
  }
}

async function prepareUploadInner(file: File): Promise<PreparedUpload> {
  const ext = extOf(file.name);

  if (file.type === "text/plain" || ext === "txt") {
    const { text, note } = truncateText(await file.text());
    return { kind: "text", text, note };
  }

  if (file.type === "application/pdf" || ext === "pdf") {
    return preparePdf(file);
  }

  if (
    file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    ext === "docx"
  ) {
    return prepareDocx(file);
  }

  if (
    file.type.startsWith("image/") ||
    ["png", "jpg", "jpeg", "webp", "heic"].includes(ext)
  ) {
    return { kind: "file", base64: await shrinkImage(file), type: "image/jpeg" };
  }

  // Old .doc and anything else: send it as-is when it fits; otherwise the
  // browser cannot read it, so say so.
  if (file.size <= MAX_DIRECT_UPLOAD_BYTES) {
    return {
      kind: "file",
      base64: await toBase64(file),
      type: file.type || EXT_MIME[ext] || "",
    };
  }
  throw new Error(
    "This file is too big to read in the browser for its type. Save it as a PDF or DOCX, or upload a file up to 3 MB."
  );
}

// ─── PDF ──────────────────────────────────────────────

type PdfModule = typeof import("pdfjs-dist");

async function loadPdfjs(): Promise<PdfModule> {
  const pdfjs = await import("pdfjs-dist");
  // The worker file is copied to public/ from the same pdfjs-dist version.
  if (!pdfjs.GlobalWorkerOptions.workerSrc) {
    pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  }
  return pdfjs;
}

async function preparePdf(file: File): Promise<PreparedUpload> {
  const pdfjs = await loadPdfjs();
  let doc: Awaited<ReturnType<PdfModule["getDocument"]>["promise"]>;
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    useSystemFonts: true,
    disableFontFace: true,
  });
  try {
    doc = await loadingTask.promise;
  } catch (err) {
    // Let the top-level wrapper turn a failed reader/worker download into a
    // connection message before treating the file as damaged.
    if (isReaderLoadError(err)) throw err;
    const name = (err as { name?: string })?.name || "";
    if (name === "PasswordException") {
      throw new Error("This PDF is locked with a password. Remove the password and upload it again.");
    }
    // Small files can still be tried on the server.
    if (file.size <= MAX_DIRECT_UPLOAD_BYTES) {
      return { kind: "file", base64: await toBase64(file), type: "application/pdf" };
    }
    throw new Error("Could not read this PDF. It may be damaged. Try another file.");
  }

  try {
    const out: string[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      let line = "";
      for (const item of content.items) {
        if (!("str" in item) || typeof item.str !== "string") continue;
        line += item.str;
        if ("hasEOL" in item && item.hasEOL) {
          out.push(line);
          line = "";
        } else {
          line += " ";
        }
      }
      if (line.trim()) out.push(line);
      out.push("");
      page.cleanup();
      if (out.join("\n").length > MAX_TEXT_CHARS) break;
    }

    const raw = out.join("\n").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
    if (raw.replace(/\s/g, "").length >= 20) {
      const { text, note } = truncateText(raw);
      return { kind: "text", text, note };
    }

    // No selectable text: this is a scan. Draw the first pages into one JPEG.
    const pageCount = Math.min(doc.numPages, SCAN_PAGE_LIMIT);
    const rendered: HTMLCanvasElement[] = [];
    let height = 0;
    for (let n = 1; n <= pageCount; n++) {
      const page = await doc.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: SCAN_PAGE_WIDTH / base.width });
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas unavailable");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport }).promise;
      page.cleanup();
      rendered.push(canvas);
      height += canvas.height;
    }

    const combined = document.createElement("canvas");
    combined.width = SCAN_PAGE_WIDTH;
    combined.height = Math.max(1, height);
    const cctx = combined.getContext("2d");
    if (!cctx) throw new Error("Canvas unavailable");
    cctx.fillStyle = "#fff";
    cctx.fillRect(0, 0, combined.width, combined.height);
    let y = 0;
    for (const pageCanvas of rendered) {
      cctx.drawImage(pageCanvas, 0, y);
      y += pageCanvas.height;
    }

    const base64 = encodeJpegUnder(combined, MAX_IMAGE_BYTES);
    const usedPages = doc.numPages > pageCount
      ? `the first ${pageCount} of ${doc.numPages} pages`
      : `${pageCount} page${pageCount === 1 ? "" : "s"}`;
    const onePage = pageCount === 1;
    return {
      kind: "file",
      base64,
      type: "image/jpeg",
      note: `This PDF is a scan (no selectable text), so ${usedPages} ${onePage ? "was read as an image" : "were read as images"}.`,
    };
  } finally {
    await Promise.resolve()
      .then(() => loadingTask.destroy())
      .catch(() => { /* transport already closed */ });
  }
}

// ─── DOCX ─────────────────────────────────────────────

async function prepareDocx(file: File): Promise<PreparedUpload> {
  try {
    const mammoth = await import("mammoth");
    const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    const raw = String(result.value || "").replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
    if (raw.replace(/\s/g, "").length >= 20) {
      const { text, note } = truncateText(raw);
      return { kind: "text", text, note };
    }
  } catch (err) {
    // A failed reader download is a connection problem, not a bad file.
    if (isReaderLoadError(err)) throw err;
    // Fall through to the small-file path below.
  }
  if (file.size <= MAX_DIRECT_UPLOAD_BYTES) {
    return {
      kind: "file",
      base64: await toBase64(file),
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    };
  }
  throw new Error("Could not read text from this DOCX. It may be empty or damaged. Try another file.");
}

// ─── Images ───────────────────────────────────────────

/** Draw an image file into a JPEG canvas of at most `maxSide` on each edge. */
async function drawImage(file: File, maxSide: number): Promise<HTMLCanvasElement> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("Could not open this image. Try a JPG or PNG file.");
  }
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  // JPEG has no alpha channel; a transparent PNG would otherwise turn black.
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return canvas;
}

/**
 * Encode a canvas as JPEG and step the quality and size down until the
 * decoded bytes fit under `maxBytes`. Returns raw base64 (no data: prefix).
 */
function encodeJpegUnder(canvas: HTMLCanvasElement, maxBytes: number): string {
  let current = canvas;
  for (const scale of [1, 0.8, 0.65, 0.5]) {
    if (scale < 1) {
      const next = document.createElement("canvas");
      next.width = Math.max(1, Math.round(canvas.width * scale));
      next.height = Math.max(1, Math.round(canvas.height * scale));
      const ctx = next.getContext("2d");
      if (!ctx) throw new Error("Canvas unavailable");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, next.width, next.height);
      ctx.drawImage(current, 0, 0, next.width, next.height);
      current = next;
    }
    for (const quality of [0.82, 0.7, 0.58, 0.45]) {
      const dataUrl = current.toDataURL("image/jpeg", quality);
      const base64 = dataUrl.split(",")[1] || "";
      if ((base64.length * 3) / 4 <= maxBytes) return base64;
    }
  }
  throw new Error("Could not shrink this image enough. Try a smaller image.");
}

async function shrinkImage(file: File): Promise<string> {
  const canvas = await drawImage(file, 1600);
  return encodeJpegUnder(canvas, MAX_IMAGE_BYTES);
}
