/**
 * Re-read every scanned paper from DRAWN page images.
 *
 * Stages (run in this order, each one resumes where it stopped):
 *   node _redo_scans.mjs render    draw every PDF page to .cache/rendered/<hash>/pNN.jpg
 *   node _redo_scans.mjs extract   one Gemini call per drawn page -> .cache/render-ocr/<hash>-pNN.json
 *   node _redo_scans.mjs verify    compare each page's list with the page image; fix, then compare again
 *   node _redo_scans.mjs assemble  build .cache/render-extracted.json from the verified page lists
 *
 * Every page is compared with the image it was read from. A page that differs
 * gets the corrected list and is compared again, up to MAX_ROUNDS times.
 */
import {
  readFileSync,
  writeFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  statSync,
} from "node:fs";
import { join, basename } from "node:path";
import { createHash } from "node:crypto";
import { PROMPT, parseQuestions, toParsed, repairJsonEscapes } from "./scripts/past-questions/ocr.mjs";
import { openPdf } from "./scripts/past-questions/page-render.mjs";

const STAGE = process.argv[2] || "render";
const RENDER_DIR = ".cache/rendered";
const OCR_DIR = ".cache/render-ocr";
const OUT = ".cache/render-extracted.json";
const MAX_ROUNDS = Number(process.env.REDO_ROUNDS || 3);
const LANES = Number(process.env.REDO_LANES || 6);
const WIDTH = Number(process.env.REDO_WIDTH || 1500);
const QUALITY = Number(process.env.REDO_QUALITY || 84);
const MODELS = ["gemini-3.5-flash-lite", "gemini-flash-lite-latest", "gemini-3.5-flash"];

mkdirSync(RENDER_DIR, { recursive: true });
mkdirSync(OCR_DIR, { recursive: true });

const inventory = JSON.parse(readFileSync(".cache/scan-inventory.json", "utf8")).filter((r) => r.file);

// ─── Keys ───────────────────────────────────────────────────────────
import { loadKeys } from "./scripts/past-questions/ai.mjs";
const keys = loadKeys().filter((k) => k.provider === "gemini");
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
      if (keys.some((x) => x.key === k.key)) continue;
      keys.push({ provider: "gemini", key: k.key });
    }
  }
} catch (e) {
  console.log("supabase keys skipped:", String(e.message || e).slice(0, 80));
}
console.log("gemini keys:", keys.length);

let keyIndex = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pad = (n) => String(n).padStart(2, "0");
const pageFile = (hash, n) => join(RENDER_DIR, hash, `p${pad(n)}.jpg`);
const ocrFile = (hash, n) => join(OCR_DIR, `${hash}-p${pad(n)}.json`);
const finalFile = (hash, n) => join(OCR_DIR, `${hash}-p${pad(n)}.final.json`);

let reqOk = 0;
let reqFail = 0;
const stat = {};
const coolUntil = new Map(); // key index -> time it can be used again
async function ask(text, jpg, label) {
  const body = JSON.stringify({
    contents: [
      {
        parts: [
          { text },
          { inline_data: { mime_type: "image/jpeg", data: jpg.toString("base64") } },
        ],
      },
    ],
    generationConfig: { temperature: 0.1, maxOutputTokens: 8192 },
  });
  const rounds = Math.max(15, keys.length * 3);
  let lastErr = "";
  const reasons = {};
  for (let attempt = 0; attempt < rounds; attempt++) {
    let idx = -1;
    for (let j = 0; j < keys.length; j++) {
      const c = (keyIndex + j) % keys.length;
      if ((coolUntil.get(c) || 0) <= Date.now()) { idx = c; break; }
    }
    if (idx < 0) { await sleep(2000); continue; }
    keyIndex = idx + 1;
    const key = keys[idx];
    const model = MODELS[attempt % MODELS.length];
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key.key}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body,
          signal: AbortSignal.timeout(90000),
        }
      );
      if (!res.ok) {
        lastErr = `HTTP ${res.status}`;
        stat[res.status] = (stat[res.status] || 0) + 1;
        reasons[res.status] = (reasons[res.status] || 0) + 1;
        const detail = await res.text().catch(() => "");
        if (res.status === 429) {
          const retryAfter = Number(res.headers.get("retry-after")) || 0;
          const quotaDay = /per day|daily/i.test(detail);
          coolUntil.set(idx, Date.now() + (quotaDay ? 3600_000 : Math.max(retryAfter * 1000, 12000)));
        } else if (res.status === 400 || res.status === 401 || res.status === 403) {
          coolUntil.set(idx, Date.now() + 3600_000);
        } else {
          await sleep(500);
        }
        continue;
      }
      const data = await res.json();
      const out = (data.candidates?.[0]?.content?.parts || [])
        .map((p) => p.text || "")
        .join("")
        .trim();
      if (!out) { lastErr = "empty"; continue; }
      reqOk++;
      return out;
    } catch (e) {
      lastErr = `${e.name}: ${String(e.message || e).slice(0, 70)}`;
      await sleep(500);
    }
  }
  reqFail++;
  throw new Error(`${label}: ${lastErr} ${JSON.stringify(reasons)}`);
}

async function pool(items, lanes, fn) {
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < items.length) {
      const item = items[next++];
      await fn(item);
      done++;
      if (done % 10 === 0) console.log(`  .. ${done}/${items.length} ${new Date().toISOString().slice(11, 19)} ${JSON.stringify(stat)}`);
    }
  };
  await Promise.all(Array.from({ length: Math.min(lanes, items.length) }, worker));
}

// ─── render ─────────────────────────────────────────────────────────
if (STAGE === "render") {
  for (const row of inventory) {
    const dir = join(RENDER_DIR, row.hash);
    mkdirSync(dir, { recursive: true });
    let pdf;
    try {
      pdf = await openPdf(readFileSync(row.file));
    } catch (e) {
      console.log("! cannot open", row.file, String(e.message).slice(0, 80));
      continue;
    }
    let made = 0, skipped = 0;
    try {
      row.pdfPages = pdf.numPages;
      for (let n = 1; n <= pdf.numPages; n++) {
        const file = pageFile(row.hash, n);
        if (existsSync(file) && statSync(file).size > 1000) { skipped++; continue; }
        const jpg = await pdf.render(n, { width: WIDTH, quality: QUALITY });
        writeFileSync(file, jpg);
        made++;
      }
    } finally {
      await pdf.close();
    }
    console.log(basename(row.file), "pages", pdf.numPages, "drawn", made, "skipped", skipped);
  }
  writeFileSync(".cache/scan-inventory.json", JSON.stringify(inventory, null, 1));
  console.log("render done");
  process.exit(0);
}

// ─── page list ──────────────────────────────────────────────────────
const allPages = [];
for (const row of inventory) {
  const dir = join(RENDER_DIR, row.hash);
  if (!existsSync(dir)) continue;
  for (const f of readdirSync(dir).filter((n) => /^p\d+\.jpg$/.test(n)).sort()) {
    allPages.push({ row, hash: row.hash, n: Number(f.match(/\d+/)[0]), jpg: join(dir, f) });
  }
}
console.log("pages on disk:", allPages.length, "for files:", new Set(allPages.map((p) => p.hash)).size);

const subjectOf = (row) => row.subject || (row.isY2 ? "" : "");
const tag = (p) => `${basename(p.row.file)} p${p.n}`;

// ─── extract ────────────────────────────────────────────────────────
if (STAGE === "extract") {
  const todo = allPages.filter((p) => !existsSync(ocrFile(p.hash, p.n)));
  console.log("extract todo:", todo.length, "of", allPages.length);
  await pool(todo, LANES, async (p) => {
    const jpg = readFileSync(p.jpg);
    const text =
      `${PROMPT}\n\nSubject: ${subjectOf(p.row) || "the course"}\n` +
      "The image is one page of the same paper. Return the questions of this page in page order.";
    try {
      const raw = await ask(text, jpg, tag(p));
      const read = parseQuestions(raw);
      writeFileSync(ocrFile(p.hash, p.n), JSON.stringify({ questions: read.questions, subject: read.subject }, null, 1));
    } catch (e) {
      console.log("  ! extract", tag(p), String(e.message).slice(0, 90));
    }
  });
  const left = allPages.filter((p) => !existsSync(ocrFile(p.hash, p.n))).length;
  console.log("extract done; requests ok", reqOk, "failed", reqFail, "pages without result", left);
  process.exit(0);
}

// ─── verify ─────────────────────────────────────────────────────────
const VERIFY_RULES = `Rules for the list:
- multiple choice: options list ALL choices exactly as printed, without the letter (no "A)", no "a."). correctAnswer is the ZERO-BASED INDEX of the correct option as a string. answerKey is the exact text of that option.
- If a question prints no options, write exactly four distinct plausible options of similar length, put the correct answer among them, and return its zero-based index.
- A one-line factual prompt ("Define osmosis", "State the unit of...") is type "short_answer": no options, the answer text in correctAnswer.
- A question that asks to explain, describe, discuss, derive or justify is type "theory": no options, correctAnswer and answerKey hold the MODEL ANSWER in two to five complete sentences, and explanation holds the expected points (4-8 points separated by semicolons).
- If the paper prints no answer key, solve each question yourself from the subject.
- explanation: max 12 words for multiple choice and short answer; the rubric for theory.
- Ignore page numbers, headers, examiner names and instructions.`;

const VERIFY_PROMPT = `You check a list of exam questions against the image of the exam page they came from.
The image is the source of truth. The list was read from it and may hold mistakes.
Check every detail:
1. Nothing missing: every question on the page is in the list, in page order. Add any question that is missing.
2. Wording: exact words, punctuation, blanks (___), numbers, units, symbols, formulas, sub/superscripts. Copy each question word-for-word.
3. Options: all choices as printed, in the same order, without the letter.
4. Correct answer: matches the answer printed on the page (answer key, bold or marked option). Free of guesswork only when the page prints no answer.
5. No question or option is invented; no text from another page.
Do not rewrite wording that already matches the image. Fix only what differs from the image.
${VERIFY_RULES}
If the list matches the image exactly, return {"same":true,"issues":[],"questions":[]}.
If anything differs or is missing, return {"same":false,"issues":["what was wrong"],"questions":[the complete corrected list of this page in the same shape as the input]}.
JSON only.`;

function parseVerify(raw) {
  let text = String(raw).replace(/^```json\s*/i, "").replace(/^```\s*/, "").replace(/\s*```$/, "").trim();
  const first = text.indexOf("{");
  if (first > 0) text = text.slice(first);
  const last = text.lastIndexOf("}");
  if (last > 0) text = text.slice(0, last + 1);
  let obj;
  try { obj = JSON.parse(text); } catch { obj = JSON.parse(repairJsonEscapes(text)); }
  if (typeof obj.same !== "boolean") throw new Error("no same flag");
  return {
    same: obj.same,
    issues: Array.isArray(obj.issues) ? obj.issues.map(String) : [],
    questions: Array.isArray(obj.questions) ? obj.questions : [],
  };
}

const shape = (q) => ({
  type: q.type || "multiple_choice",
  question: String(q.question || ""),
  options: Array.isArray(q.options) ? q.options.map(String) : [],
  correctAnswer: String(q.correctAnswer ?? ""),
  answerKey: String(q.answerKey ?? ""),
  explanation: String(q.explanation ?? ""),
});

if (STAGE === "verify") {
  const files = allPages
    .map((p) => finalFile(p.hash, p.n))
    .filter((f) => existsSync(f));
  const todo = allPages.filter((p) => existsSync(ocrFile(p.hash, p.n)) && !existsSync(finalFile(p.hash, p.n)));
  console.log("verify todo:", todo.length, "of", allPages.length, "(already checked", files.length + ")");

  const verifyOnce = async (p, questions, round) => {
    const text =
      `${VERIFY_PROMPT}\n\nSubject: ${subjectOf(p.row) || "the course"}\n` +
      `Page ${p.n}. Current list of this page:\n${JSON.stringify({ questions: questions.map(shape) })}`;
    const raw = await ask(text, readFileSync(p.jpg), `${tag(p)} v${round}`);
    return parseVerify(raw);
  };

  await pool(todo, LANES, async (p) => {
    const first = JSON.parse(readFileSync(ocrFile(p.hash, p.n), "utf8"));
    let questions = (first.questions || []).map(shape);
    const log = [{ round: 0, issues: [], count: questions.length }];
    let same = false;
    let round = 0;
    while (round < MAX_ROUNDS && !same) {
      round++;
      try {
        const res = await verifyOnce(p, questions, round);
        if (res.same) {
          same = true;
          log.push({ round, same: true, issues: res.issues });
        } else if (res.questions.length) {
          const next = res.questions.map(shape).filter((q) => String(q.question || "").trim().length >= 12);
          const before = JSON.stringify(questions);
          questions = next;
          log.push({ round, same: false, issues: res.issues, changed: JSON.stringify(next) !== before, count: next.length });
          // Corrected list still differs: the loop sends it back to compare again.
        } else {
          log.push({ round, same: false, issues: res.issues, error: "no corrected list returned" });
          break;
        }
      } catch (e) {
        log.push({ round, error: String(e.message).slice(0, 100) });
        break;
      }
    }
    writeFileSync(
      finalFile(p.hash, p.n),
      JSON.stringify({ questions, same, rounds: round, log, at: new Date().toISOString() }, null, 1)
    );
    if (!same) console.log("  ~ not settled:", tag(p), JSON.stringify(log).slice(0, 160));
  });
  const left = allPages.filter((p) => existsSync(ocrFile(p.hash, p.n)) && !existsSync(finalFile(p.hash, p.n))).length;
  console.log("verify done; requests ok", reqOk, "failed", reqFail, "pages left", left, "todo was", todo.length);
  process.exit(0);
}

// ─── assemble ───────────────────────────────────────────────────────
if (STAGE === "assemble") {
  const out = [];
  for (const row of inventory) {
    const pages = [];
    let sameCount = 0, unsettled = 0, rounds = 0;
    const dir = join(RENDER_DIR, row.hash);
    const count = existsSync(dir) ? readdirSync(dir).filter((n) => /^p\d+\.jpg$/.test(n)).length : 0;
    for (let n = 1; n <= count; n++) {
      const f = finalFile(row.hash, n);
      const src = existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : null;
      const raw = src || (existsSync(ocrFile(row.hash, n)) ? JSON.parse(readFileSync(ocrFile(row.hash, n), "utf8")) : { questions: [] });
      if (src) { rounds += src.rounds || 0; if (src.same) sameCount++; else unsettled++; }
      else unsettled++;
      pages.push({ n, questions: raw.questions || [], same: src?.same ?? false, verified: !!src });
    }
    const seen = new Set();
    const questions = [];
    for (const pg of pages) {
      for (const q of pg.questions) {
        const item = toParsed(q, row.subject || "");
        if (!item || !item.question || item.question.length < 12 || !(item.correctAnswer || "").length) continue;
        const k = item.question.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
        if (seen.has(k)) continue;
        seen.add(k);
        item.page = pg.n;
        questions.push(item);
      }
    }
    out.push({
      hash: row.hash, file: row.file, name: basename(row.file), isY2: !!row.isY2,
      subject: row.subject || null, level: row.level ?? null, semester: row.semester ?? null,
      pages: count, verifiedPages: sameCount, unsettledPages: unsettled, verifyRounds: rounds,
      questions,
    });
    console.log(basename(row.file).padEnd(52), "pages", String(count).padStart(3), "same", String(sameCount).padStart(3), "unsettled", String(unsettled).padStart(2), "questions", String(questions.length).padStart(3));
  }
  writeFileSync(OUT, JSON.stringify(out, null, 1));
  const allQ = out.reduce((a, r) => a + r.questions.length, 0);
  console.log("assembled files:", out.length, "questions:", allQ, "->", OUT);
  process.exit(0);
}

console.log("unknown stage:", STAGE);
