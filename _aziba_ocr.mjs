/** OCR the remaining pages of "50+ Answered MCQs @AZIBA.pdf" (scan, 51 pages). */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import sharp from "sharp";
import { PROMPT, parseQuestions, toParsed } from "./scripts/past-questions/ocr.mjs";
import { loadKeys } from "./scripts/past-questions/ai.mjs";

const require = createRequire(import.meta.url);
const OCR_CACHE = ".cache/ocrq";
mkdirSync(OCR_CACHE, { recursive: true });
const FILE = "../files/50+ Answered MCQs @AZIBA.pdf";
const SUBJECT = "Web Programming";
const buf = readFileSync(FILE);
const hash = createHash("sha1").update(buf).digest("hex").slice(0, 16);
console.log("hash", hash);

const keys = loadKeys().filter((k) => k.provider === "gemini");
console.log("gemini keys", keys.length);
const MODELS = ["gemini-flash-lite-latest", "gemini-3.5-flash-lite", "gemini-3.5-flash"];
let keyIndex = 0;

async function loadPdfjs() {
  if (typeof globalThis.DOMMatrix === "undefined") {
    const mod = await import(pathToFileURL(require.resolve("dommatrix")).href);
    globalThis.DOMMatrix = mod.default ?? mod;
  }
  return import(pathToFileURL(require.resolve("pdfjs-dist/legacy/build/pdf.mjs")).href);
}
async function pageImages(pdfjs, page) {
  const list = await page.getOperatorList();
  const names = [];
  for (let i = 0; i < list.fnArray.length; i++) {
    const fn = list.fnArray[i];
    if (fn !== pdfjs.OPS.paintImageXObject && fn !== pdfjs.OPS.paintInlineImageXObject) continue;
    const arg = list.argsArray[i][0];
    if (typeof arg === "string") names.push(arg);
    else if (arg && arg.width && arg.data) names.push(arg);
  }
  const out = [];
  for (const name of names) {
    let img = typeof name === "string" ? null : name;
    if (!img) {
      try { img = await new Promise((resolve) => { const t = setTimeout(() => resolve(null), 1500); const got = page.objs.get(name, (v) => { clearTimeout(t); resolve(v); }); if (got && got.width) { clearTimeout(t); resolve(got); } }); } catch { continue; }
    }
    if (!img || !img.width || !img.height || !img.data) continue;
    if (img.width * img.height < 20_000) continue;
    const channels = img.kind === 1 ? 1 : img.kind === 2 ? 3 : 4;
    try {
      const b = await sharp(Buffer.from(img.data), { raw: { width: img.width, height: img.height, channels } })
        .resize({ width: 1500, withoutEnlargement: true }).jpeg({ quality: 84 }).toBuffer();
      out.push({ buf: b, area: img.width * img.height });
    } catch { /* skip */ }
  }
  out.sort((a, b) => b.area - a.area);
  return out.slice(0, 2).map((o) => o.buf);
}

function imageBody(bufs, subject) {
  return JSON.stringify({
    contents: [{ parts: [
      { text: `${PROMPT}\n\nSubject: ${subject || "the course"}\nThe ${bufs.length === 1 ? "image is one page" : `${bufs.length} images are consecutive pages`} of the same paper. Return the questions of all the pages in one list, in page order.` },
      ...bufs.map((b) => ({ inline_data: { mime_type: "image/jpeg", data: b.toString("base64") } })),
    ] }],
    generationConfig: { temperature: 0.1, maxOutputTokens: 8192 },
  });
}

const pdfjs = await loadPdfjs();
const task = pdfjs.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, useSystemFonts: true, disableFontFace: true });
const doc = await task.promise;
console.log("pages", doc.numPages);
const shots = [];
for (let p = 1; p <= doc.numPages; p++) {
  const page = await doc.getPage(p);
  let imgs = [];
  try { imgs = await pageImages(pdfjs, page); } catch { imgs = []; }
  page.cleanup();
  if (imgs.length) shots.push({ n: p, buf: imgs[0] });
  else console.log("no image on page", p);
}
await task.destroy();
console.log("shots", shots.length);

const batches = [];
for (let i = 0; i < shots.length; i += 4) {
  const chunk = shots.slice(i, i + 4);
  batches.push({ n: chunk[0].n, cacheFile: join(OCR_CACHE, `${hash}-p${chunk[0].n}.json`), body: imageBody(chunk.map((c) => c.buf), SUBJECT) });
}
const todo = batches.filter((b) => !existsSync(b.cacheFile));
console.log("batches", batches.length, "to run", todo.length, todo.map((b) => b.n).join(","));

async function callAI(body) {
  let lastErr = "";
  for (let attempt = 0; attempt < 24; attempt++) {
    const key = keys[keyIndex++ % keys.length];
    const model = MODELS[attempt % MODELS.length];
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key.key}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body, signal: AbortSignal.timeout(150000),
      });
      if (res.status === 400 || res.status === 401 || res.status === 403) {
        lastErr = `AI ${res.status}: ${(await res.text()).slice(0, 80)}`; continue;
      }
      if (!res.ok) { lastErr = `HTTP ${res.status}`; await res.text(); continue; }
      const data = await res.json();
      const text = (data.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("").trim();
      if (!text) { lastErr = "empty"; continue; }
      return parseQuestions(text);
    } catch (e) {
      lastErr = `${e.name}: ${String(e.message || e).slice(0, 70)}${e.cause ? " cause=" + (e.cause.code || e.cause.message || "") : ""}`;
    }
    console.log(`  retry ${attempt + 1}: ${lastErr}`);
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`AI failed: ${lastErr}`);
}

let failed = 0;
for (const b of todo) {
  try {
    const read = await callAI(b.body);
    writeFileSync(b.cacheFile, JSON.stringify(read, null, 1));
    console.log(`ok p${b.n}: ${(read.questions || []).length} questions`);
  } catch (e) {
    failed++;
    console.log(`FAIL p${b.n}: ${String(e.message).slice(0, 100)}`);
  }
}
console.log("done; failed", failed);
