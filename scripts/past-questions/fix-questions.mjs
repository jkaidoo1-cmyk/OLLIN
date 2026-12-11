#!/usr/bin/env node
/**
 * Fix the question bank: remove source-page junk from question text, options
 * and answer keys, split questions that hold their options and answer inside
 * the question text, drop duplicate rows, and drop questions that need a
 * drawing the bank does not have.
 *
 * Usage:
 *   node scripts/past-questions/fix-questions.mjs --local --dry
 *   node scripts/past-questions/fix-questions.mjs --local
 *   node scripts/past-questions/fix-questions.mjs --db --dry
 *   node scripts/past-questions/fix-questions.mjs --db
 *
 * A backup of every row it changes or deletes is written to .cache/ first.
 */

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";

const ROOT = process.cwd();
const DRY = process.argv.includes("--dry");
const USE_DB = process.argv.includes("--db");
const USE_LOCAL = process.argv.includes("--local");
const CHUNK = 50;

const QUESTION_COLUMNS =
  "id,quiz_id,question_text,question_type,options,correct_answer,explanation,topic,difficulty,marks,order_index,created_at,figure,preamble";

// ─── cleaning rules ────────────────────────────────────────────

const HEADER_START = /UNIVERSITY OF MINES AND TECHNOLOGY/i;
const HEADER_END = /(?:Index Number\s*:?\s*_{2,}|TIME\s*:\s*[0-9.]+\s*HOURS?|Page\s*\d+\s*of\s*\d+)/gi;

const JUNK_TAIL = [
  /\s*discuss\s+Answer\b[\s\S]*$/i,
  /\s*Answer\s*[»>][\s\S]*$/i,
  /\s*[1-9]\s*[1-9]\s*Related\s+Topics[\s\S]*$/i,
  /\s*(?:Download more sets(?: at McqMate\.com)?|McqMate\.com)[\s\S]*$/i,
  /\s*Privacy & Cookies Policy[\s\S]*$/i,
  /\s*contacts?\s*email:[\s\S]*$/i,
  /\s*Your recent visits[\s\S]*$/i,
  /\s*Answer\s*:\s*[A-D]\b[\s\S]*$/i,
  /\s*Explanation\s*:[\s\S]*$/i,
  /\s*https?:\/\/\S+[\s\S]*$/i,
];

// Web-page leftovers that only ever sit inside an option.
const OPTION_TAIL = [
  /\s*View Answer[\s\S]*$/i,
  /\s*Answer and Explanation[\s\S]*$/i,
  /\s*EXAMINERS?\s*:?[\s\S]*$/i,
  /\s*(?:Figure|Fig\.)\s*\d+\s*:[\s\S]*$/i,
  /\s*ANSWER\s*:[\s\S]*$/i,
  /\s*\d{1,2}\/\d{1,2}\/\d{4}\b[\s\S]*$/i,
  /\s+[A-Z][A-Za-z' ]{0,60}(?:Questions? (?:and|&) Answers?|Multiple Choice Que)[\s\S]*$/,
];

/** Cut the exam header and the examiner-name lines out of one string. */
export function stripSourceJunk(text, isOption = false) {
  if (!text) return text;
  let out = String(text);

  const start = out.search(HEADER_START);
  if (start >= 0) {
    const window = out.slice(start, start + 800);
    HEADER_END.lastIndex = 0;
    let end = -1;
    let m;
    while ((m = HEADER_END.exec(window))) end = m.index + m[0].length;
    out = end > 0 ? out.slice(0, start) + " " + out.slice(start + end) : out.slice(0, start);
  }

  out = out
    .replace(/Name\s*:?\s*_{2,}/gi, " ")
    .replace(/Index Number\s*:?\s*_{2,}/gi, " ")
    .replace(/Examiners?\s*:[\s\S]{0,100}$/i, " ")
    .replace(/\s*Examiners?\s*:?\s*$/i, " ")
    .replace(
      /\b(?:Ofori-Ntow\s*\/\s*(?:Adzimah|Quartey)|P\.\s*Boye\s*\/\s*E\.\s*N\.\s*Wiah|Henry Otoo|compiled by [A-Z][A-Za-z]+(?: [A-Z][A-Za-z]+)*\s*\([^)]*\))/g,
      " "
    )
    .replace(/\[\s*\d+\s*Marks?\s*\]/gi, " ")
    .replace(/^[\s,;:.]*(?:QUE|QUESTION)\s*[0-9IVX]+\b[.:]?/i, " ");

  for (const rx of JUNK_TAIL) out = out.replace(rx, "");
  if (isOption) {
    for (const rx of OPTION_TAIL) out = out.replace(rx, "");
    // A sentence after the choice ("74151. MUX integrated circuit in TTL is…")
    // is the pasted answer, not part of the option.
    const sentence = out.search(/\.\s+[A-Z][a-z]/);
    if (out.length > 60 && sentence > 20) {
      out = out.slice(0, sentence + 1);
      // Drop a letter marker left dangling by the cut ("… aeeds. b.").
      out = out.replace(/\s+[a-dA-D][.)]\s*$/, "");
    }
    // Page banners cut short by the OCR: "none of the above. Machine Design
    // Qu Answers Magnatic Circui". Cut back to the last sentence end.
    const banner = out.search(/(?:Questions? (?:and|&) Answers?|Online Quiz|TOP \d+|Multiple Choice Questions|MCQ)\b/i);
    if (out.length > 60 && banner > 20) {
      const head = out.slice(0, banner);
      const stop = Math.max(head.lastIndexOf(". "), head.lastIndexOf("; "), head.lastIndexOf(", "));
      out = stop > 10 ? out.slice(0, stop + 1) : head;
    }
  }

  // Keep a sentence's full stop; only drop separators left by a cut.
  return out.replace(/\s+/g, " ").replace(/^[\s,;:.]+|\s+$/g, "").replace(/[,\s]+$/, "").trim();
}

const INLINE = /^([\s\S]*?)\s+Answer\s*:\s*([A-D])\.?\s*([\s\S]*)$/i;

/** True when the question text holds its own options and answer. */
export function hasInlineOptions(text) {
  return (
    typeof text === "string" &&
    /(?:^|\s)A\.\s[\s\S]*\bB\.\s[\s\S]*\bC\.\s[\s\S]*\bD\.\s/.test(text) &&
    /Answer\s*:/i.test(text)
  );
}

/** Split "stem A. x B. y C. z D. w Answer: B. Explanation: …" into parts. */
export function splitInline(text) {
  const m = String(text).match(INLINE);
  if (!m) return null;
  const body = m[1].trim();
  const letter = m[2].toUpperCase();
  const rest = m[3];
  const expl = rest.match(/Explanation\s*:\s*([\s\S]*)$/i);
  const pieces = body.split(/\s+(?=[A-D]\.\s)/);
  if (pieces.length !== 5) return null;
  const options = pieces.slice(1).map((p) => p.replace(/^[A-D]\.\s*/, "").trim());
  if (options.some((o) => !o || o.length > 500)) return null;
  return {
    stem: pieces[0].trim(),
    options,
    answerIndex: "ABCD".indexOf(letter),
    explanation: expl ? expl[1].trim() : "",
  };
}

// Only a direct reference to a drawing counts. A word like "circuit" alone
// does not: "The NAND gate output will be low if…" needs no picture.
const NEEDS_PICTURE =
  /\bfig(?:ure)?\.?\s*(?:q\s*)?\d|\b(?:the|this)\s+(?:figure|diagram|graph|chart|sketch)\b|\b(?:above|below)\s+(?:figure|diagram|graph|table)\b|\bshown in (?:the )?(?:figure|diagram)\b|\b(?:figure|diagram)\s+(?:above|below|shown)\b/i;

const norm = (s) => String(s || "").replace(/\s+/g, " ").trim().toLowerCase();

/** Fix one row. Returns { row, removes }. */
export function fixRow(q) {
  const row = { ...q };
  let changed = false;
  let removes = false;
  let reason = "";

  if (row.question_text && hasInlineOptions(row.question_text)) {
    const parts = splitInline(row.question_text);
    if (parts && /^none of these\b/i.test(parts.stem)) {
      removes = true;
      reason = "question text is unreadable";
    }
    if (parts) {
      row.question_text = parts.stem;
      row.options = parts.options;
      row.correct_answer = String(parts.answerIndex);
      row.explanation = parts.explanation || row.explanation || null;
      if (row.answer_key !== undefined) row.answer_key = parts.options[parts.answerIndex];
      changed = true;
    }
  }

  const text = stripSourceJunk(row.question_text);
  if (text && text !== row.question_text) {
    row.question_text = text;
    changed = true;
  }

  // Some rows keep the letter inside the option text ("A) Financial Risk"),
  // which the page then shows twice. Strip it when the letters line up.
  if (Array.isArray(row.options) && row.options.length >= 2) {
    const prefixed = row.options.map((o, i) => {
      const m = String(o).match(/^\s*\(?([A-Da-d])\)?\s*[.)\-:y]\s+/);
      return m && m[1].toUpperCase() === "ABCD"[i] ? m[0].length : 0;
    });
    if (prefixed.every((n) => n > 0)) {
      row.options = row.options.map((o, i) => String(o).slice(prefixed[i]).trim());
      if (row.answer_key !== undefined && Number.isInteger(Number(row.correct_answer))) {
        row.answer_key = row.options[Number(row.correct_answer)] ?? row.answer_key;
      }
      changed = true;
    }
  }

  if (Array.isArray(row.options)) {
    const opts = row.options.map((o) => stripSourceJunk(o, true));
    if (JSON.stringify(opts) !== JSON.stringify(row.options)) {
      const keyIndex = Number(row.correct_answer);
      if (row.answer_key && Number.isInteger(keyIndex) && row.options[keyIndex] === row.answer_key) {
        row.answer_key = opts[keyIndex];
      }
      row.options = opts;
      changed = true;
    }
  }

  if (row.answer_key) {
    const key = stripSourceJunk(row.answer_key);
    if (key !== row.answer_key) {
      row.answer_key = key;
      changed = true;
    }
  }

  if (row.preamble) {
    const pre = stripSourceJunk(row.preamble);
    if (pre !== row.preamble) {
      row.preamble = pre;
      changed = true;
    }
  }

  // A stem that is only leftover answer text is unreadable; the row goes.
  if (/^none of these\b[\s\S]*\banswer\b/i.test(row.question_text || "")) {
    removes = true;
    reason = "question text is unreadable";
  }

  // An option that holds a second question, or a whole page of OCR, is
  // unreadable; the row goes.
  if (
    Array.isArray(row.options) &&
    row.options.some(
      (o) => String(o).length > 200 || /(?:^|\s)A\.\s[\s\S]*\sB\.\s/.test(String(o))
    )
  ) {
    removes = true;
    reason = "an option holds a second question or a page of OCR";
  }

  // A question that asks for a drawing the bank does not have cannot be
  // answered, so it goes.
  if (!row.figure) {
    const blob = [row.preamble || "", row.question_text || ""].join(" ");
    if (NEEDS_PICTURE.test(blob)) {
      removes = true;
      reason = "needs a picture the bank does not have";
    }
  }

  return { row, changed, removes, reason };
}

/** Apply the rules to a whole list. Returns summary + new list. */
export function fixAll(rows) {
  const out = [];
  const removed = [];
  const changedIds = new Set();
  const seen = new Map();
  const stats = { split: 0, cleaned: 0, dupes: 0, noPicture: 0 };

  for (const original of rows) {
    const { row, changed, removes, reason } = fixRow(original);

    if (removes) {
      stats.noPicture += 1;
      removed.push({ ...original, _why: reason });
      continue;
    }

    const key = `${row.quiz_id}|${norm(row.question_text)}`;
    if (seen.has(key)) {
      stats.dupes += 1;
      removed.push({ ...original, _why: `duplicate of ${seen.get(key)}` });
      continue;
    }
    seen.set(key, row.id);

    if (changed) {
      stats.cleaned += 1;
      out.push(row);
    } else {
      out.push(original);
    }
    if (changed) changedIds.add(row.id);
  }

  return { rows: out, removed, changedIds, stats };
}

// ─── stores ──────────────────────────────────────────────────

function loadEnv() {
  for (const name of [".env.local", ".env"]) {
    const path = join(ROOT, name);
    if (!existsSync(path)) continue;
    const env = {};
    for (const line of readFileSync(path, "utf-8").split(/\r?\n/)) {
      const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (!match) continue;
      env[match[1]] = match[2].trim().replace(/^["']|["']$/g, "");
    }
    return env;
  }
  throw new Error("no .env.local or .env found");
}

async function fetchAll(db) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from("questions")
      .select(QUESTION_COLUMNS)
      .order("id")
      .range(from, from + 999);
    if (error) throw new Error(`questions: ${error.message}`);
    rows.push(...(data || []));
    if (!data || data.length < 1000) return rows;
  }
}

async function upsert(db, rows) {
  for (let i = 0; i < rows.length; i += CHUNK) {
    const chunk = rows.slice(i, i + CHUNK);
    const { error } = await db.from("questions").upsert(chunk, { onConflict: "id" });
    if (error) throw new Error(`upsert ${i}: ${error.message}`);
    console.log(`  wrote ${i + chunk.length}/${rows.length}`);
  }
}

async function remove(db, ids) {
  for (let i = 0; i < ids.length; i += CHUNK) {
    const chunk = ids.slice(i, i + CHUNK);
    const { error } = await db.from("questions").delete().in("id", chunk);
    if (error) throw new Error(`delete ${i}: ${error.message}`);
  }
}

async function runDb() {
  const env = loadEnv();
  const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
  const rows = await fetchAll(db);
  console.log(`database questions: ${rows.length}`);

  const { rows: fixed, removed, changedIds, stats } = fixAll(rows);
  console.log(
    `clean ${stats.cleaned}, split ${stats.split}, duplicates ${stats.dupes}, no picture ${stats.noPicture}`
  );
  console.log(`changed rows: ${changedIds.size}, removed rows: ${removed.length}`);

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backup = join(ROOT, ".cache", `questions-backup-${stamp}.json`);
  writeFileSync(backup, JSON.stringify({ changed: fixed.filter((r) => changedIds.has(r.id)), removed }, null, 2));
  console.log(`backup: ${backup}`);

  if (DRY) {
    const report = {
      changed: fixed
        .filter((r) => changedIds.has(r.id))
        .map((r) => {
          const before = rows.find((row) => row.id === r.id) || {};
          return { id: r.id, before, after: r };
        }),
      removed,
    };
    writeFileSync(join(ROOT, ".cache", "fix-report.json"), JSON.stringify(report, null, 2));
    for (const r of fixed.filter((row) => changedIds.has(row.id)).slice(0, 5)) {
      console.log("---", r.id, "|", (r.question_text || "").slice(0, 100));
      console.log("   ", JSON.stringify(r.options || []).slice(0, 240));
    }
    for (const r of removed) console.log("  drop", r.id, "|", r._why, "|", (r.question_text || "").slice(0, 70));
    console.log("dry run — nothing written");
    return;
  }

  await upsert(db, fixed.filter((r) => changedIds.has(r.id)).map(({ _why, answer_key, ...r }) => r));
  await remove(db, removed.map((r) => r.id));
  console.log("database updated");
}

function runLocal() {
  const path = join(ROOT, ".ollin-questions.json");
  const rows = JSON.parse(readFileSync(path, "utf-8"));
  const { rows: fixed, removed, stats } = fixAll(rows);
  console.log(
    `local ${rows.length} → ${fixed.length} | cleaned ${stats.cleaned}, duplicates ${stats.dupes}, no picture ${stats.noPicture}`
  );
  if (DRY) {
    for (const r of removed.slice(0, 10)) console.log("  drop", r.id, "|", r._why);
    console.log("dry run — nothing written");
    return;
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  writeFileSync(join(ROOT, ".cache", `local-backup-${stamp}.json`), JSON.stringify({ rows, removed }, null, 2));
  writeFileSync(path, JSON.stringify(fixed, null, 2));
  console.log("local file written");
}

async function main() {
  if (!USE_DB && !USE_LOCAL) throw new Error("pass --db and/or --local");
  if (USE_LOCAL) runLocal();
  if (USE_DB) await runDb();
}

if (process.argv[1] && process.argv[1].endsWith("fix-questions.mjs")) main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
