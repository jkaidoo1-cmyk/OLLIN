/**
 * Fast, resumable Y2S2 question extraction.
 *
 * Builds every AI request (text chunks, scanned-page batches, images) up
 * front, keeps the ones already cached in .cache/ocrq, and runs the rest
 * in parallel across the configured Gemini keys. Results land in
 * .cache/y2s2-extracted.json in the same shape as before.
 */
import { readFileSync, readdirSync, writeFileSync, existsSync, mkdirSync, statSync } from "node:fs";
import { join, extname, basename } from "node:path";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";
import { extractText } from "./scripts/past-questions/extract.mjs";
import { PROMPT, parseQuestions, toParsed } from "./scripts/past-questions/ocr.mjs";
import { loadKeys } from "./scripts/past-questions/ai.mjs";
import { stemKey } from "./scripts/past-questions/parse.mjs";
import sharp from "sharp";

const require = createRequire(import.meta.url);
const ROOT = ".cache/y2s2/Y2S2";
const STAGE = ".cache/y2s2-extracted.json";
const OCR_CACHE = ".cache/ocrq";
mkdirSync(OCR_CACHE, { recursive: true });

const COURSES = [
  { folder: "Chem.al Pro.s Calc 2", subject: "Chemical Process Calculations II" },
  { folder: "Critical thinking", subject: "Critical Thinking & Integrated Thought" },
  { folder: "Fluid mech", subject: "Fluid Mechanics" },
  { folder: "Mass transfer", subject: "Mass Transfer Processes" },
  { folder: "Maths analysis", subject: "Mathematical Analysis" },
  { folder: "Numerical methods", subject: "Numerical Methods" },
  { folder: "Seperation processes", subject: "Separation Processes" },
];
const SKIP_RE = /(?:^|[\\/])(?:lecture\s*\d|Q&A\s+Engineering_Fluid_Mechanics|.*slides|.*handout)/i;
const TEXT_EXT = new Set([".pdf", ".docx", ".doc", ".txt"]);
const IMG_EXT = new Set([".jpg", ".jpeg", ".png", ".webp"]);
const LANES = Number(process.env.Y2S2_LANES || 8);
const MAX_OCR_PAGES = Number(process.env.OLLIN_OCR_MAX_PAGES || 150);
const BATCH = 4;

const allKeys = loadKeys().filter((k) => k.provider === "gemini");
// Admin-added keys live in the Supabase api_keys table.
try {
  const env = {};
  for (const name of [".env.local", ".env"]) {
    if (!existsSync(name)) continue;
    for (const line of readFileSync(name, "utf8").split(/\r?\n/)) {
      const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (m) env[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
    }
    break;
  }
  if (env.NEXT_PUBLIC_SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
    const { createClient } = await import("@supabase/supabase-js");
    const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
    const { data } = await db.from("api_keys").select("*").order("added_at");
    for (const k of data || []) {
      if (k.enabled === false) continue;
      if (k.provider === "groq") continue;
      if (allKeys.some((x) => x.key === k.key)) continue;
      allKeys.push({ provider: "gemini", key: k.key });
    }
  }
} catch (e) {
  console.log("supabase keys skipped:", String(e.message || e).slice(0, 80));
}
const onlyKeys = process.env.Y2S2_KEYS ? process.env.Y2S2_KEYS.split(",").map(Number) : null;
const keys = onlyKeys ? onlyKeys.map((i) => allKeys[i]).filter(Boolean) : allKeys;
console.log("gemini keys:", keys.length);
const MODELS = ["gemini-flash-lite-latest", "gemini-3.5-flash-lite", "gemini-3.5-flash"];
let keyIndex = 0;

const stage = JSON.parse(readFileSync(STAGE, "utf8"));
const stored = new Set(
  JSON.parse(readFileSync(".ollin-questions.json", "utf8")).map((q) => stemKey(q.question_text || ""))
);

function filesFor(folder) {
  const base = join(ROOT, folder);
  const out = [];
  const qdir = join(base, "Questions");
  if (existsSync(qdir)) {
    for (const name of readdirSync(qdir).sort()) {
      const p = join(qdir, name);
      if (statSync(p).isFile()) out.push(p);
    }
  }
  for (const name of readdirSync(base).sort()) {
    const p = join(base, name);
    if (statSync(p).isFile() && (TEXT_EXT.has(extname(name).toLowerCase()) || IMG_EXT.has(extname(name).toLowerCase()))) out.push(p);
  }
  return out.filter((p) => !SKIP_RE.test(p.replace(/\\/g, "/")));
}

let pdfjsPromise = null;
async function loadPdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      if (typeof globalThis.DOMMatrix === "undefined") {
        const mod = await import(pathToFileURL(require.resolve("dommatrix")).href);
        globalThis.DOMMatrix = mod.default ?? mod;
      }
      return import(pathToFileURL(require.resolve("pdfjs-dist/legacy/build/pdf.mjs")).href);
    })();
  }
  return pdfjsPromise;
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
      try {
        img = await new Promise((resolve) => {
          const t = setTimeout(() => resolve(null), 1500);
          const got = page.objs.get(name, (v) => { clearTimeout(t); resolve(v); });
          if (got && got.width) { clearTimeout(t); resolve(got); }
        });
      } catch { continue; }
    }
    if (!img || !img.width || !img.height || !img.data) continue;
    if (img.width * img.height < 20_000) continue;
    const channels = img.kind === 1 ? 1 : img.kind === 2 ? 3 : 4;
    try {
      const buf = await sharp(Buffer.from(img.data), { raw: { width: img.width, height: img.height, channels } })
        .resize({ width: Math.min(img.width, 1500), withoutEnlargement: true })
        .jpeg({ quality: 84 })
        .toBuffer();
      out.push({ buf, area: img.width * img.height });
    } catch { /* skip */ }
  }
  out.sort((a, b) => b.area - a.area);
  return out.slice(0, 2).map((o) => o.buf);
}

async function scanPages(buffer) {
  const pdfjs = await loadPdfjs();
  const task = pdfjs.getDocument({ data: new Uint8Array(buffer), isEvalSupported: false, useSystemFonts: true, disableFontFace: true });
  const doc = await task.promise;
  const shots = [];
  const total = Math.min(doc.numPages, MAX_OCR_PAGES);
  for (let p = 1; p <= total; p++) {
    const page = await doc.getPage(p);
    let imgs = [];
    try { imgs = await pageImages(pdfjs, page); } catch { imgs = []; }
    page.cleanup();
    if (imgs.length) shots.push({ n: p, buf: imgs[0] });
  }
  await task.destroy();
  return { shots, pages: doc.numPages };
}

async function docxImages(file) {
  let list = [];
  try {
    list = execFileSync("unzip", ["-Z1", file], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 })
      .split(/\r?\n/)
      .filter((n) => /^word\/media\//i.test(n));
  } catch { return []; }
  const bufs = [];
  for (const name of list.slice(0, 8)) {
    try {
      const raw = execFileSync("unzip", ["-p", file, name], { maxBuffer: 32 * 1024 * 1024 });
      bufs.push(await sharp(raw).resize({ width: 1500, withoutEnlargement: true }).jpeg({ quality: 84 }).toBuffer());
    } catch { /* skip */ }
  }
  return bufs;
}

function splitChunks(text) {
  const SIZE = 3000;
  const chunks = [];
  let current = "";
  for (const line of text.split(/\r?\n/)) {
    if (current.length + line.length + 1 > SIZE && current.trim()) {
      chunks.push(current);
      current = "";
    }
    current += line + "\n";
  }
  if (current.trim()) chunks.push(current);
  return chunks;
}

function textBody(chunk, subject) {
  return JSON.stringify({
    contents: [{
      parts: [
        {
          text:
            `${PROMPT}\n\nSubject: ${subject || "the course"}\n` +
            "Below is the text layer of a few consecutive pages of the same paper. " +
            "Return the questions of all the pages in one list, in page order. " +
            "Ignore any text that is not a question (headers, answers to earlier questions, notes).",
        },
        { text: chunk },
      ],
    }],
    generationConfig: { temperature: 0.1, maxOutputTokens: 8192 },
  });
}
function imageBody(bufs, subject) {
  return JSON.stringify({
    contents: [{
      parts: [
        {
          text:
            `${PROMPT}\n\nSubject: ${subject || "the course"}\n` +
            `The ${bufs.length === 1 ? "image is one page" : `${bufs.length} images are consecutive pages`} of the same paper. ` +
            "Return the questions of all the pages in one list, in page order.",
        },
        ...bufs.map((b) => ({ inline_data: { mime_type: "image/jpeg", data: b.toString("base64") } })),
      ],
    }],
    generationConfig: { temperature: 0.1, maxOutputTokens: 8192 },
  });
}

async function callAI(body, label) {
  let lastErr = "";
  for (let attempt = 0; attempt < 36; attempt++) {
    const key = keys[keyIndex++ % keys.length];
    const model = MODELS[attempt % MODELS.length];
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 120000);
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key.key}`,
        { method: "POST", headers: { "Content-Type": "application/json" }, body, signal: ctl.signal }
      );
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
      lastErr = `${e.name}: ${String(e.message || e).slice(0, 60)}`;
    } finally {
      clearTimeout(timer);
    }
    if (attempt % 4 === 3) console.log(`  .. retry ${label}: ${lastErr}`);
    if (attempt % 6 === 5) await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`AI failed: ${lastErr}`);
}

/** One file to process, with the tasks it still needs. */
const files = [];
const tasks = [];
let taskId = 0;

for (const course of COURSES) {
  if (!stage.courses[course.subject]) stage.courses[course.subject] = { questions: [], sources: [] };
  if (!stage.pending) stage.pending = {};
  for (const file of filesFor(course.folder)) {
    const key = `${course.subject}|${file}`;
    if (key in stage.done) continue;
    const ext = extname(file).toLowerCase();
    const entry = { key, course, file, parts: [], ready: true };
    files.push(entry);

    if (IMG_EXT.has(ext)) {
      const hash = createHash("sha1").update(readFileSync(file)).digest("hex").slice(0, 16);
      const cacheFile = join(OCR_CACHE, `img-${hash}.json`);
      if (existsSync(cacheFile)) {
        entry.ready = false;
        entry.done = true;
        entry.result = JSON.parse(readFileSync(cacheFile, "utf8"));
        continue;
      }
      const buf = await sharp(readFileSync(file)).resize({ width: 1500, withoutEnlargement: true }).jpeg({ quality: 84 }).toBuffer();
      entry.imgCache = cacheFile;
      tasks.push({ id: taskId++, kind: "img", entry, cacheFile, body: imageBody([buf], course.subject), label: basename(file) });
      entry.ready = false;
      continue;
    }

    const { text, pages } = await extractText(file).catch(() => ({ text: "", pages: 0 }));
    const clean = String(text || "").trim();
    if (ext === ".pdf" && clean.replace(/\s/g, "").length < 60) {
      const buffer = readFileSync(file);
      const hash = createHash("sha1").update(buffer).digest("hex").slice(0, 16);
      const cacheFile = join(OCR_CACHE, `${hash}.json`);
      if (existsSync(cacheFile)) {
        entry.ready = false;
        entry.done = true;
        entry.result = JSON.parse(readFileSync(cacheFile, "utf8"));
        continue;
      }
      const { shots, pages: total } = await scanPages(buffer);
      entry.pages = total;
      entry.ocrExpected = Math.ceil(shots.length / BATCH);
      entry.ocrBatches = [];
      for (let i = 0; i < shots.length; i += BATCH) {
        const chunk = shots.slice(i, i + BATCH);
        const partFile = join(OCR_CACHE, `${hash}-p${chunk[0].n}.json`);
        if (existsSync(partFile)) continue;
        entry.ocrBatches.push({ start: chunk[0].n, cacheFile: partFile });
      }
      const pendingStarts = new Set(entry.ocrBatches.map((b) => b.start));
      for (let i = 0; i < shots.length; i += BATCH) {
        const chunk = shots.slice(i, i + BATCH);
        if (!pendingStarts.has(chunk[0].n)) continue;
        tasks.push({
          id: taskId++,
          kind: "ocr",
          entry,
          cacheFile: join(OCR_CACHE, `${hash}-p${chunk[0].n}.json`),
          body: imageBody(chunk.map((c) => c.buf), course.subject),
          label: `${basename(file)} p${chunk[0].n}`,
          pages: chunk.map((c) => c.n),
        });
      }
      entry.ready = false;
      entry.ocrHash = hash;
      continue;
    }

    if (ext === ".docx" || ext === ".doc" || ext === ".txt") {
      if (clean.replace(/\s/g, "").length < 60) {
        const imgs = await docxImages(file);
        if (!imgs.length) {
          stage.done[key] = 0;
          files.pop();
          continue;
        }
        const hash = createHash("sha1").update(file).digest("hex").slice(0, 16);
        const cacheFile = join(OCR_CACHE, `img-docx-${hash}.json`);
        if (existsSync(cacheFile)) {
          entry.ready = false;
          entry.done = true;
          entry.result = JSON.parse(readFileSync(cacheFile, "utf8"));
          continue;
        }
        entry.imgCache = cacheFile;
        tasks.push({ id: taskId++, kind: "img", entry, cacheFile, body: imageBody(imgs, course.subject), label: basename(file) });
        entry.ready = false;
        continue;
      }
    }

    // Text paper: one task per chunk.
    const hash = createHash("sha1").update(clean).digest("hex").slice(0, 16);
    const chunks = splitChunks(clean);
    entry.textHash = hash;
    entry.chunkCount = chunks.length;
    entry.imgCache = null;
    chunks.forEach((chunk, n) => {
      const partFile = join(OCR_CACHE, `txt-${hash}-c${n}.json`);
      if (existsSync(partFile)) return;
      tasks.push({ id: taskId++, kind: "txt", entry, cacheFile: partFile, body: textBody(chunk, course.subject), label: `${basename(file)} c${n}` });
    });
    entry.ready = false;
  }
}

console.log(`files to process: ${files.length} | AI tasks to run: ${tasks.length}`);

let completed = 0;
let failed = 0;
const entryPending = new Map();
for (const f of files) entryPending.set(f, 0);
for (const t of tasks) {
  entryPending.set(t.entry, (entryPending.get(t.entry) || 0) + 1);
}
// Entries whose files were all cached (no queued task) assemble at the end.
const hadTasks = new Set(tasks.map((t) => t.entry));

async function finishEntry(entry) {
  const course = entry.course;
  const key = entry.key;
  let raw = [];
  if (entry.done && entry.result) {
    raw = (entry.result.questions || []).map((q) => toParsed(q, course.subject));
  } else if (entry.textHash) {
    let have = 0;
    for (let n = 0; n < entry.chunkCount; n++) {
      const partFile = join(OCR_CACHE, `txt-${entry.textHash}-c${n}.json`);
      if (!existsSync(partFile)) continue;
      have++;
      const part = JSON.parse(readFileSync(partFile, "utf8"));
      for (const q of part.questions || []) raw.push(toParsed(q, course.subject));
    }
    if (have < entry.chunkCount) return; // some chunks failed: retry on next run
  } else if (entry.ocrHash) {
    // Collect the cached batches in page order.
    const filesInDir = readdirSync(OCR_CACHE).filter((n) => n.startsWith(`${entry.ocrHash}-p`) && n.endsWith(".json"));
    if (filesInDir.length < entry.ocrExpected) return; // some batches failed: retry next run
    filesInDir.sort((a, b) => Number(a.match(/-p(\d+)\.json$/)[1]) - Number(b.match(/-p(\d+)\.json$/)[1]));
    for (const name of filesInDir) {
      const part = JSON.parse(readFileSync(join(OCR_CACHE, name), "utf8"));
      for (const q of part.questions || []) raw.push(toParsed(q, course.subject));
    }
  } else if (entry.imgCache) {
    if (!existsSync(entry.imgCache)) return;
    const part = JSON.parse(readFileSync(entry.imgCache, "utf8"));
    for (const q of part.questions || []) raw.push(toParsed(q, course.subject));
  }
  const clean = raw.filter(Boolean).filter((q) => q.question && q.question.length >= 12 && (q.correctAnswer || "").length >= 1);
  const bucket = stage.courses[course.subject];
  const seen = new Set(bucket.questions.map((q) => stemKey(q.question || "")));
  const fresh = [];
  for (const q of clean) {
    const k = stemKey(q.question || "");
    if (!k || seen.has(k) || stored.has(k)) continue;
    seen.add(k);
    fresh.push(q);
  }
  if (fresh.length) {
    bucket.questions.push(...fresh);
    bucket.sources.push({ file: basename(entry.file), count: fresh.length });
  }
  stage.done[key] = fresh.length;
  writeFileSync(STAGE, JSON.stringify(stage, null, 1));
  console.log(`  + ${course.subject} | ${basename(entry.file)}: ${fresh.length} new`);
  completed++;
}

async function worker() {
  while (true) {
    const t = tasks.shift();
    if (!t) return;
    console.log(`  > ${t.label}`);
    try {
      const read = await callAI(t.body, t.label);
      mkdirSync(OCR_CACHE, { recursive: true });
      writeFileSync(t.cacheFile, JSON.stringify(read, null, 1));
      // Final combined cache for scans/images, like ocr.mjs writes.
      if (t.kind === "ocr") {
        // Combined file is written in finishEntry only if every batch exists; skip separate file.
      }
    } catch (e) {
      failed++;
      console.log(`  ! ${t.label}: ${String(e.message).slice(0, 100)}`);
    }
    const left = (entryPending.get(t.entry) || 1) - 1;
    entryPending.set(t.entry, left);
    if (left === 0) await finishEntry(t.entry);
  }
}

await Promise.all(Array.from({ length: LANES }, worker));
for (const entry of files) {
  if (entry.ready === false && !stage.done[entry.key] && !hadTasks.has(entry)) {
    await finishEntry(entry);
  }
}
writeFileSync(STAGE, JSON.stringify(stage, null, 1));
console.log(`DONE files=${files.length} failedTasks=${failed} finished=${completed}`);
