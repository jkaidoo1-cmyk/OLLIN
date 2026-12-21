/** Extract questions from the matched loose files in ../files with all Gemini keys. */
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import sharp from "sharp";
import { extractText } from "./scripts/past-questions/extract.mjs";
import { PROMPT, parseQuestions, toParsed } from "./scripts/past-questions/ocr.mjs";
import { loadKeys } from "./scripts/past-questions/ai.mjs";

const require = createRequire(import.meta.url);
const OCR_CACHE = ".cache/ocrq";
mkdirSync(OCR_CACHE, { recursive: true });

const allKeys = loadKeys().filter((k) => k.provider === "gemini");
try {
  const env = {};
  for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) env[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
  }
  if (env.NEXT_PUBLIC_SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
    const { createClient } = await import("@supabase/supabase-js");
    const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
    const { data } = await db.from("api_keys").select("*").order("added_at");
    for (const k of data || []) {
      if (k.enabled === false || k.provider === "groq") continue;
      if (allKeys.some((x) => x.key === k.key)) continue;
      allKeys.push({ provider: "gemini", key: k.key });
    }
  }
} catch (e) { console.log("supabase keys skipped:", String(e.message || e).slice(0, 80)); }
console.log("gemini keys:", allKeys.length);
const keys = allKeys;
const MODELS = ["gemini-flash-lite-latest", "gemini-3.5-flash-lite", "gemini-3.5-flash"];
let keyIndex = 0;

const SKIP = /lecture|handout|notes\b|notes |slides|template|regulation|\.ppt|manual|syllabus|course outline|proposal|literature|sample table|chapter|textbook|book|act 20|act_|local governance|mineral rights|land tenure|land administration|land use planning|land information|urban planning|geodesy|photogrammetry|remote sensing|gis applications|physical geography|geology of ghana|environmental geology|structural geology|engineering practice|project work|research methods|internship|industrial attachment|tutorial sheet|tutorials/i;
const IS_Q = /exam|quiz|question|mcq|obj|past|test|assignment|solution|answer|marking|solved|problem|sheet|ca\b|mid ?sem|end ?of ?sem|resit|supp/i;

const scanRows = JSON.parse(readFileSync(".cache/loose-scan.json", "utf8")).filter((x) => x.subject);
// Merge files classified by AI into a course name.
if (existsSync(".cache/loose-classify.json")) {
  const all = JSON.parse(readFileSync(".cache/loose-scan.json", "utf8"));
  const byFile = new Map(all.map((x) => [x.file, x]));
  const cls = JSON.parse(readFileSync(".cache/loose-classify.json", "utf8"));
  const courses = JSON.parse(readFileSync(".ollin-courses.json", "utf8"));
  const ROMAN = { i: "1", ii: "2", iii: "3", iv: "4", v: "5", vi: "6" };
  const words = (t) => String(t || "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").split(" ")
    .map((w) => ROMAN[w] || w).filter((w) => w && w !== "and" && w !== "the" && w !== "of").join(" ");
  const termFor = (subject) => {
    const same = courses.filter((c) => words(c.name) === words(subject));
    const counts = new Map();
    for (const c of same) { const key = `${c.year}/${c.semester}`; counts.set(key, (counts.get(key) || 0) + 1); }
    const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
    if (!best) return null;
    const [level, semester] = best[0].split("/").map(Number);
    return { level, semester };
  };
  const have = new Set(scanRows.map((x) => x.file));
  let added = 0;
  for (const c of cls) {
    if (!c.subject || have.has(c.file)) continue;
    const row = byFile.get(c.file);
    if (!row) continue;
    const term = termFor(c.subject);
    if (!term) continue;
    scanRows.push({ ...row, subject: c.subject, level: term.level, semester: term.semester });
    added++;
  }
  console.log("classified files added:", added);
}
const seenHash = new Set();
const entries = [];
for (const row of scanRows) {
  const name = row.file;
  if (SKIP.test(name) && !IS_Q.test(name)) continue;
  if (row.pages > 150 && !IS_Q.test(name)) continue;
  const full = join("..", "files", name);
  let buf;
  try { buf = readFileSync(full); } catch { continue; }
  const md5 = createHash("md5").update(buf).digest("hex");
  if (seenHash.has(md5)) continue;
  seenHash.add(md5);
  entries.push({ ...row, full, buf, md5 });
}
console.log("files to extract:", entries.length);

const tasks = [];
const entryState = new Map();
for (const entry of entries) {
  entryState.set(entry, { pending: 0, tasks: [] });
  if (entry.scan) {
    const hash = createHash("sha1").update(entry.buf).digest("hex").slice(0, 16);
    entry.ocrHash = hash;
    const pages = Math.min(entry.pages || 1, 20);
    entry.pageCount = pages;
    // Collect shot buffers lazily in `prepareScans`.
  } else {
    const { text } = await extractText(entry.full).catch(() => ({ text: "" }));
    const clean = String(text || "").trim();
    const hash = createHash("sha1").update(clean).digest("hex").slice(0, 16);
    entry.textHash = hash;
    const chunks = [];
    let cur = "";
    for (const line of clean.split(/\r?\n/)) {
      if (cur.length + line.length + 1 > 3000 && cur.trim()) { chunks.push(cur); cur = ""; }
      cur += line + "\n";
    }
    if (cur.trim()) chunks.push(cur);
    const keepChunk = (c) => IS_Q.test(entry.file) || /\?|\b(question|questions|mcq|choose|select|which|what|define|state|explain|calculate|determine|find the|solve|answer|option|correct)\b/i.test(c);
    entry.chunks = chunks.slice(0, 10).filter(keepChunk);
  }
}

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
        .resize({ width: Math.min(img.width, Number(process.env.LOOSE_IMG_W || 1500)), withoutEnlargement: true }).jpeg({ quality: Number(process.env.LOOSE_IMG_Q || 84) }).toBuffer();
      out.push({ buf: b, area: img.width * img.height });
    } catch { /* skip */ }
  }
  out.sort((a, b) => b.area - a.area);
  return out.slice(0, 2).map((o) => o.buf);
}

function textBody(chunk, subject) {
  return JSON.stringify({
    contents: [{ parts: [
      { text: `${PROMPT}\n\nSubject: ${subject || "the course"}\nBelow is the text layer of a few consecutive pages of the same paper. Return the questions of all the pages in one list, in page order. Ignore any text that is not a question (headers, answers to earlier questions, notes).` },
      { text: chunk },
    ] }],
    generationConfig: { temperature: 0.1, maxOutputTokens: 8192 },
  });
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

// Build tasks, first for text files.
for (const entry of entries) {
  if (entry.scan) continue;
  entry.chunks.forEach((chunk, n) => {
    const cacheFile = join(OCR_CACHE, `txt-${entry.textHash}-c${n}.json`);
    tasks.push({ kind: "txt", entry, n, cacheFile, body: textBody(chunk, entry.subject) });
  });
}

// Scans: get page images, cache 4 pages per batch.
console.log("preparing scans...");
const pdfjs = await loadPdfjs();
for (const entry of entries) {
  if (!entry.scan) continue;
  try {
    const task = pdfjs.getDocument({ data: new Uint8Array(entry.buf), isEvalSupported: false, useSystemFonts: true, disableFontFace: true });
    const doc = await task.promise;
    const shots = [];
    const total = Math.min(doc.numPages, entry.pageCount);
    for (let p = 1; p <= total; p++) {
      const page = await doc.getPage(p);
      let imgs = [];
      try { imgs = await pageImages(pdfjs, page); } catch { imgs = []; }
      page.cleanup();
      if (imgs.length) shots.push({ n: p, buf: imgs[0] });
    }
    await task.destroy();
    entry.ocrExpected = Math.ceil(shots.length / 4);
    for (let i = 0; i < shots.length; i += 4) {
      const chunk = shots.slice(i, i + 4);
      const cacheFile = join(OCR_CACHE, `${entry.ocrHash}-p${chunk[0].n}.json`);
      tasks.push({ kind: "ocr", entry, n: chunk[0].n, cacheFile, body: imageBody(chunk.map((c) => c.buf), entry.subject) });
    }
  } catch (e) {
    console.log("  scan error", entry.file.slice(0, 50), e.message.slice(0, 60));
    entry.ocrExpected = 0;
  }
}

const todo = tasks.filter((t) => !existsSync(t.cacheFile));
console.log(`tasks total ${tasks.length}, cached ${tasks.length - todo.length}, to run ${todo.length}`);
if (process.env.LOOSE_DEBUG) {
  todo.forEach((t, i) => console.log(`  TODO ${i} kind=${t.kind} n=${t.n} file=${String(t.entry.file).slice(0, 60)} body=${t.body.length} cache=${t.cacheFile.slice(-30)}`));
}

const AI_TIMEOUT = Number(process.env.LOOSE_TIMEOUT || 120000);
const AI_MODELS = process.env.LOOSE_MODELS ? process.env.LOOSE_MODELS.split(",") : MODELS;
async function callAI(body) {
  let lastErr = "";
  for (let attempt = 0; attempt < Math.max(12, keys.length * 4); attempt++) {
    const key = keys[keyIndex++ % keys.length];
    const model = AI_MODELS[attempt % AI_MODELS.length];
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), AI_TIMEOUT);
    const t0 = Date.now();
    if (process.env.LOOSE_DEBUG) console.log(`  TRY model=${model} key=${keyIndex % keys.length} len=${body.length} attempt=${attempt}`);
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key.key}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body, signal: ctl.signal,
      });
      if (res.status === 400 || res.status === 401 || res.status === 403) {
        const t = await res.text();
        throw new Error(`AI ${res.status}: ${t.slice(0, 80)}`);
      }
      if (!res.ok) { lastErr = `HTTP ${res.status}`; await res.text(); continue; }
      const data = await res.json();
      const text = (data.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("").trim();
      if (!text) { lastErr = "empty"; continue; }
      return parseQuestions(text);
    } catch (e) {
      lastErr = `${e.name}: ${String(e.message || e).slice(0, 60)}${e.cause ? " cause=" + (e.cause.code || e.cause.message || "") : ""}`;
      if (process.env.LOOSE_DEBUG) console.log(`  ERR ${lastErr} after ${Date.now() - t0}ms`);
    } finally { clearTimeout(timer); }
    if (attempt % 4 === 3) console.log(`  .. retry: ${lastErr}`);
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`AI failed: ${lastErr}`);
}

let done = 0, failed = 0;
const LANES = Number(process.env.LOOSE_LANES || 4);
let next = 0;
async function worker() {
  while (next < todo.length) {
    const t = todo[next++];
    try {
      const read = await callAI(t.body);
      writeFileSync(t.cacheFile, JSON.stringify(read, null, 1));
      t.ok = true;
    } catch (e) {
      failed++;
      console.log("  !", t.entry.file.slice(0, 50), t.n, String(e.message).slice(0, 80));
    }
    done++;
    if (done % 25 === 0) console.log("  progress", done, "/", todo.length, "failed", failed);
  }
}
await Promise.all(Array.from({ length: LANES }, worker));
console.log("AI done; failed tasks:", failed);

// Assemble per-file questions.
const results = [];
for (const entry of entries) {
  const raw = [];
  if (entry.scan) {
    if (!entry.ocrExpected) {
      // still try combined cache (single page scans written as -pN)
    }
    const names = readdirSync(OCR_CACHE).filter((n) => n.startsWith(`${entry.ocrHash}-p`) && n.endsWith(".json"));
    names.sort((a, b) => Number(a.match(/-p(\d+)\.json$/)[1]) - Number(b.match(/-p(\d+)\.json$/)[1]));
    for (const name of names) {
      try {
        const part = JSON.parse(readFileSync(join(OCR_CACHE, name), "utf8"));
        for (const q of part.questions || []) raw.push(toParsed(q, entry.subject));
      } catch { /* ignore */ }
    }
  } else {
    entry.chunks.forEach((_, n) => {
      const f = join(OCR_CACHE, `txt-${entry.textHash}-c${n}.json`);
      if (!existsSync(f)) return;
      try {
        const part = JSON.parse(readFileSync(f, "utf8"));
        for (const q of part.questions || []) raw.push(toParsed(q, entry.subject));
      } catch { /* ignore */ }
    });
  }
  const questions = raw.filter(Boolean).filter((q) => q.question && q.question.length >= 12 && (q.correctAnswer || "").length >= 1);
  if (questions.length) results.push({ file: entry.file, subject: entry.subject, level: entry.level, semester: entry.semester, questions });
}
writeFileSync(".cache/loose-extracted.json", JSON.stringify(results, null, 1));
console.log("files with questions:", results.length, "total questions:", results.reduce((a, r) => a + r.questions.length, 0));
