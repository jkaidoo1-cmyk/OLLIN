/**
 * Past-question pipeline: draw each PDF page as a full-page JPEG.
 *
 * The earlier scan reader lifted the picture stored inside a page. That misses
 * pages drawn from shapes and text, and it can pick the wrong picture when a
 * page holds several. Drawing the page gives the same image a reader sees:
 * every word, line, box and picture on it.
 *
 * pdfjs-dist draws with a canvas. @napi-rs/canvas is the canvas it already
 * ships for Node, and sharp turns the canvas into a small JPEG for the AI.
 */

import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import sharp from "sharp";

const require = createRequire(import.meta.url);

let pdfjsPromise = null;
async function loadPdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      const globals = globalThis;
      if (typeof globals.DOMMatrix === "undefined") {
        const mod = await import(pathToFileURL(require.resolve("dommatrix")).href);
        globals.DOMMatrix = mod.default ?? mod;
      }
      return import(pathToFileURL(require.resolve("pdfjs-dist/legacy/build/pdf.mjs")).href);
    })();
  }
  return pdfjsPromise;
}

/**
 * Draw one pdfjs page on a white canvas and return it as a JPEG.
 * Accepts a page from a document another script already opened.
 */
export async function renderPage(page, opts = {}) {
  const width = Number(opts.width || 1500);
  const quality = Number(opts.quality || 84);
  const { createCanvas } = await import("@napi-rs/canvas");
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: width / base.width });
  const canvas = createCanvas(Math.max(1, Math.ceil(viewport.width)), Math.max(1, Math.ceil(viewport.height)));
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport, canvas }).promise;
  const png = canvas.toBuffer("image/png");
  return sharp(png).jpeg({ quality }).toBuffer();
}

/**
 * Open a PDF buffer and return a small helper to draw its pages.
 *
 * @param {Buffer} buffer  the PDF bytes
 * @returns {Promise<{ numPages: number, render: (n: number, opts?: object) => Promise<Buffer>, close: () => Promise<void> }>}
 */
export async function openPdf(buffer) {
  const pdfjs = await loadPdfjs();
  const task = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    isEvalSupported: false,
    useSystemFonts: true,
    disableFontFace: true,
  });
  const doc = await task.promise;

  return {
    numPages: doc.numPages,
    /** Draw page `n` (1-based) on a white canvas and return it as a JPEG. */
    async render(n, opts = {}) {
      const page = await doc.getPage(n);
      try {
        return await renderPage(page, opts);
      } finally {
        page.cleanup();
      }
    },
    async close() {
      await Promise.resolve()
        .then(() => task.destroy())
        .catch(() => {});
    },
  };
}

/**
 * Draw every page of a PDF (up to maxPages) and return the JPEG of each.
 *
 * @param {Buffer} buffer
 * @param {{maxPages?: number, width?: number, quality?: number}} options
 * @returns {Promise<Array<{n: number, buf: Buffer}>>}
 */
export async function renderPdfPages(buffer, options = {}) {
  const maxPages = Math.min(Number(options.maxPages || 60), 1e9);
  const pdf = await openPdf(buffer);
  const out = [];
  try {
    const total = Math.min(pdf.numPages, maxPages);
    for (let n = 1; n <= total; n++) {
      out.push({ n, buf: await pdf.render(n, options) });
    }
    return out;
  } finally {
    await pdf.close();
  }
}
