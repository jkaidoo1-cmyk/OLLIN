/**
 * Extract questions from the two new Technical Drawing papers using every
 * configured Gemini key (local + Supabase) in parallel lanes.
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { extractText } from "./scripts/past-questions/extract.mjs";
import { PROMPT, parseQuestions, toParsed } from "./scripts/past-questions/ocr.mjs";
import { loadKeys } from "./scripts/past-questions/ai.mjs";

const require = createRequire(import.meta.url);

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
} catch (e) {
  console.log("supabase keys skipped:", String(e.message || e).slice(0, 80));
}
console.log("gemini keys:", allKeys.length);
const MODELS = ["gemini-3.5-flash-lite", "gemini-flash-lite-latest", "gemini-3.5-flash"];
let keyIndex = 0;

async function loadPdfjs() {
  if (typeof globalThis.DOMMatrix === "undefined") {
    const mod = await import(pathToFileURL(require.resolve("dommatrix")).href);
    globalThis.DOMMatrix = mod.default ?? mod;
  }
  return import(pathToFileURL(require.resolve("pdfjs-dist/legacy/build/pdf.mjs")).href);
}

async function pageJpeg(file, pageNo) {
  const sharp = (await import("sharp")).default;
  const pdfjs = await loadPdfjs();
  const buf = readFileSync(file);
  const task = pdfjs.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, useSystemFonts: true, disableFontFace: true });
  const doc = await task.promise;
  const page = await doc.getPage(pageNo);
  const list = await page.getOperatorList();
  let best = null;
  for (let i = 0; i < list.fnArray.length; i++) {
    const fn = list.fnArray[i];
    if (fn !== pdfjs.OPS.paintImageXObject && fn !== pdfjs.OPS.paintInlineImageXObject) continue;
    const arg = list.argsArray[i][0];
    let img = typeof arg === "string" ? null : arg;
    if (!img) {
      try {
        img = await new Promise((resolve) => {
          const got = page.objs.get(arg, resolve);
          if (got && got.width) resolve(got);
        });
      } catch { continue; }
    }
    if (!img || !img.width || !img.height || !img.data) continue;
    if (!best || img.width * img.height > best.width * best.height) best = img;
  }
  await task.destroy();
  if (!best) throw new Error(`no image on page ${pageNo}`);
  const channels = best.kind === 1 ? 1 : best.kind === 2 ? 3 : 4;
  return sharp(Buffer.from(best.data), { raw: { width: best.width, height: best.height, channels } })
    .resize({ width: 1500, withoutEnlargement: true })
    .jpeg({ quality: 88 })
    .toBuffer();
}

async function callAI(parts, label) {
  let lastErr = "";
  for (let attempt = 0; attempt < Math.max(18, allKeys.length * 2); attempt++) {
    const key = allKeys[keyIndex++ % allKeys.length];
    const model = MODELS[attempt % MODELS.length];
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 90000);
    try {
      const body = JSON.stringify({
        contents: [{ parts }],
        generationConfig: { temperature: 0.1, maxOutputTokens: 8192 },
      });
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
      lastErr = `${e.name}: ${String(e.message || e).slice(0, 80)}`;
    } finally {
      clearTimeout(timer);
    }
    if (attempt % 5 === 4) await new Promise((r) => setTimeout(r, 800));
  }
  throw new Error(`AI failed for ${label}: ${lastErr}`);
}

const JOBS = [
  {
    id: "gl127",
    label: "GL_127_5 (2).pdf",
    subject: "Technical Drawing",
    async parts() {
      const { text } = await extractText("../files/GL_127_5 (2).pdf");
      return [
        { text: `${PROMPT}\n\nSubject: Technical Drawing\nBelow is the text layer of the exam paper. The paper question refers to Fig. 1, which is attached on the same page. Return the question and a clear model answer the examiner expects.` },
        { text: String(text || "").trim() },
      ];
    },
  },
  {
    id: "td2021",
    label: "2021 TD Exams With Marking Scheme (2).pdf",
    subject: "Technical Drawing",
    async parts() {
      const buf = await pageJpeg("../files/2021 TD Exams With Marking Scheme (2).pdf", 1);
      return [
        { text: `${PROMPT}\n\nSubject: Technical Drawing\nThe image is page 1 of the paper. It is a Technical Drawing question that asks the student to draw views of the isometric bracket shown. Return the question and a clear model answer the examiner expects.` },
        { inline_data: { mime_type: "image/jpeg", data: buf.toString("base64") } },
      ];
    },
  },
];

const results = {};
await Promise.all(
  JOBS.map(async (job) => {
    try {
      const read = await callAI(await job.parts(), job.label);
      const parsed = (read.questions || []).map((q) => toParsed(q, job.subject)).filter(Boolean);
      results[job.id] = { label: job.label, subject: job.subject, printedSubject: read.subject, questions: parsed };
      console.log(`+ ${job.id}: ${parsed.length} question(s) — subject "${read.subject}"`);
    } catch (e) {
      results[job.id] = { label: job.label, subject: job.subject, error: String(e.message || e) };
      console.log(`! ${job.id}: ${e.message}`);
    }
  })
);
writeFileSync(".cache/newfiles-extracted.json", JSON.stringify(results, null, 2));
console.log("written .cache/newfiles-extracted.json");
