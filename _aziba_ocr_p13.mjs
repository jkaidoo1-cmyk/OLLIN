/** OCR pages 13-16 of the AZIBA scan, one page per request. */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import sharp from "sharp";
import { PROMPT, parseQuestions } from "./scripts/past-questions/ocr.mjs";
import { loadKeys } from "./scripts/past-questions/ai.mjs";

const require = createRequire(import.meta.url);
const FILE = "../files/50+ Answered MCQs @AZIBA.pdf";
const SUBJECT = "Web Programming";
const buf = readFileSync(FILE);
const hash = createHash("sha1").update(buf).digest("hex").slice(0, 16);
const keys = loadKeys().filter((k) => k.provider === "gemini");
const MODELS = ["gemini-3.5-flash-lite", "gemini-flash-lite-latest", "gemini-3.5-flash"];
let keyIndex = 0;

if (typeof globalThis.DOMMatrix === "undefined") {
  const mod = await import(pathToFileURL(require.resolve("dommatrix")).href);
  globalThis.DOMMatrix = mod.default ?? mod;
}
const pdfjs = await import(pathToFileURL(require.resolve("pdfjs-dist/legacy/build/pdf.mjs")).href);

async function pageImages(page) {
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
        .resize({ width: 1200, withoutEnlargement: true }).jpeg({ quality: 78 }).toBuffer();
      out.push({ buf: b, area: img.width * img.height });
    } catch { /* skip */ }
  }
  out.sort((a, b) => b.area - a.area);
  return out.slice(0, 2).map((o) => o.buf);
}
function imageBody(bufs) {
  return JSON.stringify({
    contents: [{ parts: [
      { text: `${PROMPT}\n\nSubject: ${SUBJECT}\nThe ${bufs.length === 1 ? "image is one page" : "images are consecutive pages"} of the same paper. Return the questions of all the pages in one list, in page order.` },
      ...bufs.map((b) => ({ inline_data: { mime_type: "image/jpeg", data: b.toString("base64") } })),
    ] }],
    generationConfig: { temperature: 0.1, maxOutputTokens: 8192 },
  });
}
async function callAI(body) {
  let lastErr = "";
  for (let attempt = 0; attempt < 18; attempt++) {
    const key = keys[keyIndex++ % keys.length];
    const model = MODELS[attempt % MODELS.length];
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key.key}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body, signal: AbortSignal.timeout(90000),
      });
      if (!res.ok) { lastErr = `HTTP ${res.status}`; await res.text(); continue; }
      const data = await res.json();
      const text = (data.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("").trim();
      if (!text) { lastErr = "empty"; continue; }
      return parseQuestions(text);
    } catch (e) { lastErr = `${e.name}: ${String(e.message || e).slice(0, 70)}`; }
    console.log("  retry", attempt + 1, lastErr);
    await new Promise((r) => setTimeout(r, 800));
  }
  throw new Error(`AI failed: ${lastErr}`);
}

const task = pdfjs.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, useSystemFonts: true, disableFontFace: true });
const doc = await task.promise;
const all = [];
for (const p of [13, 14, 15, 16]) {
  const pf = join(".cache/ocrq", `${hash}-x${p}.json`);
  if (existsSync(pf)) { all.push(...(JSON.parse(readFileSync(pf, "utf8")).questions || [])); console.log("cached page", p); continue; }
  const page = await doc.getPage(p);
  const imgs = await pageImages(page);
  page.cleanup();
  const read = await callAI(imageBody(imgs.slice(0, 1)));
  writeFileSync(pf, JSON.stringify(read, null, 1));
  console.log("ok page", p, (read.questions || []).length);
  all.push(...(read.questions || []));
}
await task.destroy();
writeFileSync(join(".cache/ocrq", `${hash}-p13.json`), JSON.stringify({ questions: all }, null, 1));
console.log("done; total", all.length);
