/**
 * Merge the verified drawn-page extraction into the quiz store.
 *
 *   node _redo_merge.mjs            dry run: report what would change
 *   node _redo_merge.mjs --apply    write local store + Supabase
 *
 * For each scanned paper:
 *  - an old question (read from the picture inside the page) is matched to the
 *    questions in the store, then the verified question from the drawn page is
 *    compared with each store row: wording, options, correct answer, explanation
 *  - a store row is changed only where its content differs from the verified one
 *  - a verified question that the old read missed is added to the quiz that
 *    holds the paper's other questions
 *  - store rows that the old read gave and the drawn page did not confirm are
 *    left untouched and reported (they were likely edited or removed on purpose)
 */
import { readFileSync, writeFileSync, existsSync, readdirSync, copyFileSync } from "node:fs";
import { join, basename } from "node:path";
import { createHash } from "node:crypto";
import { toParsed } from "./scripts/past-questions/ocr.mjs";

const APPLY = process.argv.includes("--apply");
const FILE_FILTER = (process.argv.find((a) => a.startsWith("--file=")) || "").slice(7);
const READ = (n) => JSON.parse(readFileSync(n, "utf8"));
const now = () => new Date().toISOString();

const inventory = READ(".cache/scan-inventory.json");
const fresh = READ(".cache/render-extracted.json");
const store = READ(".ollin-questions.json");
const quizzes = READ(".ollin-quizzes.json");
const quizById = new Map(quizzes.map((q) => [q.id, q]));

const PREFIX = /^\s*(?:Q\s*)?\d+(?:\.\d+)*\s*[\.\)]\s*/;
const norm = (s) =>
  String(s || "")
    .replace(PREFIX, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const wordSet = (s) => new Set(norm(s).split(" ").filter((w) => w.length > 1));
function overlap(a, b) {
  const A = typeof a === "string" ? wordSet(a) : a;
  const B = typeof b === "string" ? wordSet(b) : b;
  if (!A.size || !B.size) return 0;
  let hit = 0;
  for (const w of A) if (B.has(w)) hit++;
  return hit / Math.max(A.size, B.size);
}
const clean = (s) => String(s || "").replace(PREFIX, "").replace(/\s+/g, " ").trim();
const sameList = (a, b) =>
  Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => norm(x) === norm(b[i]));

// ─── old (embedded-picture) extraction per hash ────────────────────
function oldQuestions(row) {
  const hash = row.hash;
  const names = readdirSync(".cache/ocrq").filter(
    (n) => n.startsWith(hash + "-") && /-(p|x)\d+\.json$/.test(n)
  );
  names.sort((a, b) => Number(a.match(/-[px](\d+)\.json$/)[1]) - Number(b.match(/-[px](\d+)\.json$/)[1]));
  if (!names.length && existsSync(`.cache/ocrq/${hash}.json`)) names.push(`${hash}.json`);
  const out = [];
  const seen = new Set();
  for (const name of names) {
    try {
      const part = JSON.parse(readFileSync(join(".cache/ocrq", name), "utf8"));
      for (const q of part.questions || []) {
        const p = toParsed(q, "");
        if (!p) continue;
        p.question = clean(p.question);
        const k = norm(p.question);
        if (seen.has(k)) continue;
        seen.add(k);
        out.push(p);
      }
    } catch {}
  }
  return out;
}

// ─── store index ────────────────────────────────────────────────────
const storeByNorm = new Map();
for (const q of store) {
  const k = norm(q.question_text);
  if (!k) continue;
  if (!storeByNorm.has(k)) storeByNorm.set(k, []);
  storeByNorm.get(k).push(q);
}
const storeSets = store.map((q) => ({ q, set: wordSet(q.question_text) }));

function matchStore(text, quizHint = null) {
  const k = norm(text);
  if (storeByNorm.has(k)) return { rows: storeByNorm.get(k), via: "exact", score: 1 };
  const set = wordSet(text);
  if (!set.size) return null;
  let best = null, second = 0;
  for (const s of storeSets) {
    if (quizHint && !quizHint.has(s.q.quiz_id)) continue;
    const o = overlap(set, s.set);
    if (!best || o > best.score) { second = best ? best.score : second; best = { q: s.q, score: o }; }
    else if (o > second) second = o;
  }
  if (best && best.score >= 0.78) return { rows: [best.q], via: "fuzzy", score: best.score, second };
  return null;
}

function matchInList(text, list) {
  const k = norm(text);
  const exact = list.find((q) => norm(q.question) === k);
  if (exact) return { q: exact, score: 1, via: "exact" };
  const set = wordSet(text);
  let best = null;
  for (const q of list) {
    const o = overlap(set, wordSet(q.question));
    if (!best || o > best.score) best = { q, score: o };
  }
  return best && best.score >= 0.75 ? { ...best, via: "fuzzy" } : null;
}

// ─── plan ───────────────────────────────────────────────────────────
const patches = new Map(); // store row id -> {patch, row, file}
const additions = []; // { file, q, targetQuiz }
const report = [];
const leftovers = [];
const usedNew = new Set();

const MAX_INDEX = new Map();
for (const q of store) MAX_INDEX.set(q.quiz_id, Math.max(MAX_INDEX.get(q.quiz_id) || 0, (q.order_index ?? 0) + 1));

for (const f of fresh) {
  if (FILE_FILTER && !`${f.name} ${f.hash}`.toLowerCase().includes(FILE_FILTER.toLowerCase())) continue;
  const invRow = inventory.find((r) => r.hash === f.hash) || {};
  const oldQs = oldQuestions(invRow);
  // old -> store rows
  const oldHits = new Map();
  const quizCount = new Map();
  let oldMatched = 0;
  for (const old of oldQs) {
    const hit = matchStore(old.question);
    if (!hit) continue;
    oldHits.set(norm(old.question), hit.rows);
    oldMatched++;
    for (const r of hit.rows) quizCount.set(r.quiz_id, (quizCount.get(r.quiz_id) || 0) + 1);
  }
  const targetQuiz = [...quizCount.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || null;

  let exactText = 0, fuzzyText = 0, updated = 0, sameRows = 0, newRows = 0, droppedOld = 0, added = 0, dup = 0;
  const samples = [];

  for (const q of f.questions) {
    if (!/\.pdf$/i.test(f.name)) continue;
    const text = clean(q.question);
    const mOld = matchInList(text, oldQs);
    let rows = mOld ? oldHits.get(norm(mOld.q.question)) || oldHits.get(norm(clean(mOld.q.question))) : null;
    if (!rows && mOld) {
      // old question had no store row (removed earlier) -> do not re-add
      droppedOld++;
      usedNew.add(f.hash + "|" + q.question);
      continue;
    }

    const next = {
      question_text: text,
      choices: q.choices && q.choices.length ? q.choices.map((c) => c.text) : null,
      correctAnswer: q.correctAnswer,
      answer_type: q.type || (q.choices && q.choices.length ? "multiple_choice" : "short_answer"),
      explanation: q.explanation || null,
    };

    if (!rows) {
      // the drawn page holds a question the old read never saw
      const already = matchStore(text, targetQuiz ? new Set([targetQuiz]) : null);
      if (already) { dup++; continue; }
      if (!targetQuiz) { leftovers.push({ file: f.name, text: text.slice(0, 90), why: "no target quiz" }); continue; }
      additions.push({ file: f.name, quiz_id: targetQuiz, q: next });
      added++;
      usedNew.add(f.hash + "|" + q.question);
      continue;
    }

    for (const row of rows) {
      if (patches.has(row.id)) continue; // one store row, one patch
      const patch = {};
      if (norm(row.question_text) === norm(text)) exactText++;
      else { fuzzyText++; patch.question_text = text; }
      const rowIsMc = row.question_type === "multiple_choice" || (row.options && row.options.length > 0);
      if (next.choices) {
        if (!rowIsMc || !sameList(row.options, next.choices)) {
          patch.options = next.choices;
          patch.question_type = "multiple_choice";
          patch.marks = 1;
        } else if (Array.isArray(row.options) && row.options.some((o, i) => o !== next.choices[i])) {
          // same words, different casing/punctuation: keep the store's form
        }
        const opts = patch.options || row.options;
        const correctIdx = opts.findIndex((o) => norm(o) === norm(next.correctAnswer));
        if (correctIdx < 0) {
          leftovers.push({ file: f.name, text: text.slice(0, 70), why: `answer "${String(next.correctAnswer).slice(0, 40)}" not in options` });
        } else {
          if (patch.options || String(row.correct_answer) !== String(correctIdx)) {
            patch.correct_answer = String(correctIdx);
            patch.answer_key = opts[correctIdx];
          }
        }
      } else if (rowIsMc) {
        patch.options = null;
        patch.question_type = next.answer_type === "theory" ? "theory" : "short_answer";
        patch.marks = patch.question_type === "theory" ? 10 : 2;
        patch.correct_answer = String(next.correctAnswer);
        patch.answer_key = String(next.correctAnswer);
      } else {
        if (next.answer_type === "theory" && row.question_type !== "theory") { patch.question_type = "theory"; patch.marks = 10; }
        if (norm(row.correct_answer) !== norm(next.correctAnswer)) {
          patch.correct_answer = String(next.correctAnswer);
          patch.answer_key = String(next.correctAnswer);
        }
      }
      if (next.explanation && norm(row.explanation) !== norm(next.explanation)) patch.explanation = next.explanation;

      if (Object.keys(patch).length) {
        patches.set(row.id, { patch, row, file: f.name });
        updated++;
        if (samples.length < 4) samples.push({ from: row.question_text.slice(0, 80), patch: Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, JSON.stringify(v).slice(0, 120)])) });
      } else sameRows++;
    }
  }

  report.push({ file: f.name, hash: f.hash, pages: f.pages, verified: f.verifiedPages, unsettled: f.unsettledPages, newQ: f.questions.length, oldQ: oldQs.length, oldMatched, updated, sameRows, added, dup, droppedOld, exactText, fuzzyText, targetQuiz, samples });
}

// dedupe additions globally
const seenAdd = new Set();
const finalAdds = [];
for (const a of additions) {
  const k = norm(a.q.question_text);
  if (seenAdd.has(k) || storeByNorm.has(k)) continue;
  seenAdd.add(k);
  finalAdds.push(a);
}

console.log("files with questions:", report.length);
for (const r of report) {
  if (!r.newQ && !r.oldQ) continue;
  console.log(
    `${r.file.slice(0, 46).padEnd(46)} old=${String(r.oldQ).padStart(3)} matched=${String(r.oldMatched).padStart(3)} new=${String(r.newQ).padStart(3)} ` +
    `update=${String(r.updated).padStart(3)} same=${String(r.sameRows).padStart(3)} add=${String(r.added).padStart(2)} drop=${String(r.droppedOld).padStart(2)} text(same/diff)=${r.exactText}/${r.fuzzyText}`
  );
}
console.log("rows to update:", patches.size, "questions to add:", finalAdds.length, "leftovers:", leftovers.length);
for (const r of report) for (const s of r.samples) console.log("  SAMPLE", r.file.slice(0, 26), "|", s.from, "=>", JSON.stringify(s.patch).slice(0, 220));
if (leftovers.length) console.log("leftovers:\n" + leftovers.slice(0, 30).map((l) => `  ${l.file.slice(0, 30)} | ${l.why} | ${l.text}`).join("\n"));

// old questions not confirmed by the drawn page (untouched, reported)
writeFileSync(".cache/redo-merge-report.json", JSON.stringify({ at: now(), report, patches: [...patches.values()].map((p) => ({ id: p.row.id, file: p.file, patch: p.patch })), additions: finalAdds, leftovers }, null, 1));
console.log("report -> .cache/redo-merge-report.json");

if (!APPLY) { console.log("dry run. Add --apply to write."); process.exit(0); }

// ─── apply ──────────────────────────────────────────────────────────
copyFileSync(".ollin-questions.json", ".cache/questions.before-redo-scans.json");
copyFileSync(".cache/loose-extracted.json", ".cache/loose-extracted.before-redo-scans.json");

const byId = new Map(store.map((q) => [q.id, q]));
const at = now();
const addedRows = [];
for (const { patch, row } of patches.values()) Object.assign(byId.get(row.id), patch);

for (const a of finalAdds) {
  const i = MAX_INDEX.get(a.quiz_id) || 0;
  MAX_INDEX.set(a.quiz_id, i + 1);
  const q = a.q;
  const isMc = !!q.choices;
  const row = {
    id: `${a.quiz_id}-q${i}`,
    quiz_id: a.quiz_id,
    question_text: q.question_text,
    question_type: isMc ? "multiple_choice" : q.answer_type === "theory" ? "theory" : "short_answer",
    options: isMc ? q.choices : null,
    correct_answer: isMc ? String(q.choices.findIndex((o) => norm(o) === norm(q.correctAnswer))) : String(q.correctAnswer),
    explanation: q.explanation || null,
    topic: null,
    difficulty: "medium",
    marks: isMc ? 1 : q.answer_type === "theory" ? 10 : 2,
    order_index: i,
    created_at: at,
    answer_key: isMc ? q.choices.find((o) => norm(o) === norm(q.correctAnswer)) ?? q.correctAnswer : q.correctAnswer,
  };
  store.push(row);
  addedRows.push(row);
  const set = wordSet(q.question_text);
  storeSets.push({ q: row, set });
  storeByNorm.set(norm(q.question_text), [row]);
}
writeFileSync(".ollin-questions.json", JSON.stringify(store, null, 2));

// keep the loose extraction file in step with the corrected questions (files it holds)
const loose = READ(".cache/loose-extracted.json");
let looseChanged = 0;
for (const f of fresh) {
  const entry = loose.find((e) => e.file === f.name);
  if (!entry) continue;
  entry.questions = f.questions.map((q) => {
    const { page, ...rest } = q;
    return rest;
  });
  looseChanged++;
}
writeFileSync(".cache/loose-extracted.json", JSON.stringify(loose, null, 1));
console.log("loose-extracted entries refreshed:", looseChanged);

// ─── Supabase ───────────────────────────────────────────────────────
const env = {};
for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) env[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
}
const { createClient } = await import("@supabase/supabase-js");
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
const uuidFrom = (seed) => {
  const hex = createHash("sha1").update(`ollin-past-questions:${seed}`).digest("hex").slice(0, 32);
  const v = hex.slice(0, 12) + "4" + hex.slice(13, 16) + "8" + hex.slice(17, 32);
  return `${v.slice(0, 8)}-${v.slice(8, 12)}-${v.slice(12, 16)}-${v.slice(16, 20)}-${v.slice(20, 32)}`;
};
const COLS = ["id", "quiz_id", "question_text", "question_type", "options", "correct_answer", "explanation", "topic", "difficulty", "marks", "order_index", "created_at", "figure", "preamble"];
const pick = (row) => Object.fromEntries(COLS.filter((c) => row[c] !== undefined).map((c) => [c, row[c]]));

// only rows whose quiz exists in Supabase
const quizIdsRemote = new Set();
for (let from = 0; ; from += 1000) {
  const { data, error } = await db.from("quizzes").select("id").range(from, from + 999);
  if (error) throw new Error(error.message);
  for (const r of data || []) quizIdsRemote.add(r.id);
  if (!data || data.length < 1000) break;
}

const upserts = [];
let missingQuiz = 0;
for (const { row } of patches.values()) {
  const dbQuiz = uuidFrom(row.quiz_id);
  if (!quizIdsRemote.has(dbQuiz)) { missingQuiz++; continue; }
  const full = byId.get(row.id);
  upserts.push(pick({ ...full, id: uuidFrom(full.id), quiz_id: dbQuiz }));
}
for (const row of addedRows) {
  const dbQuiz = uuidFrom(row.quiz_id);
  if (!quizIdsRemote.has(dbQuiz)) { missingQuiz++; continue; }
  upserts.push(pick({ ...row, id: uuidFrom(row.id), quiz_id: dbQuiz }));
}
console.log("supabase upserts:", upserts.length, "rows skipped (quiz not in Supabase):", missingQuiz);
let ok = 0;
for (let i = 0; i < upserts.length; i += 50) {
  const chunk = upserts.slice(i, i + 50);
  for (let attempt = 1; attempt <= 8; attempt++) {
    const { error } = await db.from("questions").upsert(chunk, { onConflict: "id" });
    if (!error) { ok += chunk.length; break; }
    if (attempt === 8) throw new Error(`upsert ${i}: ${error.message}`);
    console.log("retry upsert", i, error.message);
    await new Promise((r) => setTimeout(r, 1200 * attempt));
  }
}
console.log("supabase rows written:", ok);
