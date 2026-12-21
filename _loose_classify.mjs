/**
 * Classify the unmatched loose files in ../files by course name with Gemini.
 * Text files send the text head; scan files send the first page image.
 * Writes .cache/loose-classify.json as an array of { file, subject }.
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import sharp from "sharp";
import { extractText } from "./scripts/past-questions/extract.mjs";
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
const MODELS = ["gemini-flash-lite-latest", "gemini-3.5-flash-lite", "gemini-3.5-flash"];
let keyIndex = 0;

const courses = JSON.parse(readFileSync(".ollin-courses.json", "utf8"));
const names = [...new Set(courses.map((c) => c.name))].sort();
const NAME_SET = new Set(names.map((n) => n.toLowerCase()));

const scan = JSON.parse(readFileSync(".cache/loose-scan.json", "utf8"));
const SKIP = /lecture|slides|handout|syllabus|course outline|template|regulation|chapter|book|manual|act 20|act_|act 798|act 703|act 799|act 650|policy|guidelines|instruction|concept|principle/i;
const candidates = scan.filter(
  (x) => !x.subject && (x.mcq + x.stems > 0 || x.scan) && !SKIP.test(x.file)
);
console.log("candidates:", candidates.length);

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
async function firstShot(file) {
  const pdfjs = await loadPdfjs();
  const buf = readFileSync(file);
  const task = pdfjs.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, useSystemFonts: true, disableFontFace: true });
  const doc = await task.promise;
  const total = Math.min(doc.numPages, 2);
  for (let p = 1; p <= total; p++) {
    const page = await doc.getPage(p);
    const list = await page.getOperatorList();
    let best = null;
    for (let i = 0; i < list.fnArray.length; i++) {
      const fn = list.fnArray[i];
      if (fn !== pdfjs.OPS.paintImageXObject && fn !== pdfjs.OPS.paintInlineImageXObject) continue;
      const arg = list.argsArray[i][0];
      let img = typeof arg === "string" ? null : arg;
      if (!img) {
        try { img = await new Promise((res) => { const got = page.objs.get(arg, res); if (got && got.width) res(got); }); } catch { continue; }
      }
      if (!img || !img.width || !img.height || !img.data) continue;
      if (!best || img.width * img.height > best.width * best.height) best = img;
    }
    page.cleanup();
    if (best) {
      await task.destroy();
      const channels = best.kind === 1 ? 1 : best.kind === 2 ? 3 : 4;
      return sharp(Buffer.from(best.data), { raw: { width: best.width, height: best.height, channels } })
        .resize({ width: 1200, withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer();
    }
  }
  await task.destroy();
  return null;
}

const INSTR = `You sort exam and quiz files by course.
You get a file name and some content (text or one page image).
Pick the course name from this list:
${names.join("; ")}
Reply with only the exact course name from the list.
If the file is not about one course, or you cannot tell, reply NONE.
Do not add any other text.`;

async function callAI(parts) {
  let lastErr = "";
  for (let attempt = 0; attempt < Math.max(16, allKeys.length * 4); attempt++) {
    const key = allKeys[keyIndex++ % allKeys.length];
    const model = MODELS[attempt % MODELS.length];
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 120000);
    try {
      const body = JSON.stringify({
        contents: [{ parts: [{ text: INSTR }, ...parts] }],
        generationConfig: { temperature: 0, maxOutputTokens: 200 },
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
      return text;
    } catch (e) {
      lastErr = `${e.name}: ${String(e.message || e).slice(0, 60)}`;
    } finally { clearTimeout(timer); }
    if (attempt % 4 === 3) console.log(`  .. retry: ${lastErr}`);
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(lastErr);
}

const out = [];
let done = 0, failed = 0;
let next = 0;
async function worker() {
  while (next < candidates.length) {
    const row = candidates[next++];
    const full = join("..", "files", row.file);
    try {
      const parts = [{ text: `File name: ${row.file}` }];
      if (row.scan) {
        const jpg = await firstShot(full).catch(() => null);
        if (!jpg) { done++; continue; }
        parts.push({ inline_data: { mime_type: "image/jpeg", data: jpg.toString("base64") } });
      } else {
        const { text } = await extractText(full).catch(() => ({ text: "" }));
        parts.push({ text: String(text || "").slice(0, 1800) });
      }
      const raw = await callAI(parts);
      const line = raw.split(/\r?\n/).map((s) => s.trim()).find(Boolean) || "";
      const subj = names.find((n) => n.toLowerCase() === line.toLowerCase()) || (NAME_SET.has(line.toLowerCase()) ? line : null);
      out.push({ file: row.file, subject: subj, answer: subj ? undefined : raw.slice(0, 60) });
      if (subj) console.log(`+ ${row.file} -> ${subj}`);
      else console.log(`- ${row.file}: ${raw.slice(0, 40)}`);
    } catch (e) {
      failed++;
      out.push({ file: row.file, subject: null, error: String(e.message || e).slice(0, 80) });
      console.log(`! ${row.file}: ${String(e.message || e).slice(0, 60)}`);
    }
    done++;
    writeFileSync(".cache/loose-classify.json", JSON.stringify(out, null, 1));
    if (done % 20 === 0) console.log(`  progress ${done}/${candidates.length} failed ${failed}`);
  }
}
await Promise.all(Array.from({ length: Number(process.env.LOOSE_LANES || 12) }, worker));
writeFileSync(".cache/loose-classify.json", JSON.stringify(out, null, 1));
const matched = out.filter((x) => x.subject);
console.log(`DONE classified=${matched.length}/${out.length} failed=${failed}`);
