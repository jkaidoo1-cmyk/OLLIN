/**
 * Strip leading question numbers (for example "44. ", "Q1. ", "6.2. ") from
 * question text, and add the missing instruction to the French
 * "mettre au passé composé" items in Basic French I (e12).
 * Usage: node _strip_numbers.mjs [--apply]   (default is a dry run)
 */
import { readFileSync, writeFileSync, existsSync, copyFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const APPLY = process.argv.includes("--apply");
const READ = (n) => JSON.parse(readFileSync(n, "utf8"));

function loadEnv() {
  for (const name of [".env.local", ".env"]) {
    if (!existsSync(name)) continue;
    const env = {};
    for (const line of readFileSync(name, "utf-8").split(/\r?\n/)) {
      const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (m) env[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
    }
    return env;
  }
  throw new Error("No .env.local found");
}
function uuidFrom(seed) {
  const hex = createHash("sha1").update(`ollin-past-questions:${seed}`).digest("hex").slice(0, 32);
  const v = hex.slice(0, 12) + "4" + hex.slice(13, 16) + "8" + hex.slice(17, 32);
  return `${v.slice(0, 8)}-${v.slice(8, 12)}-${v.slice(12, 16)}-${v.slice(16, 20)}-${v.slice(20, 32)}`;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function retry(label, fn, tries = 6) {
  for (let i = 1; i <= tries; i++) {
    try {
      const res = await fn();
      if (res?.error) throw new Error(res.error.message);
      return res;
    } catch (e) {
      if (i === tries) throw new Error(`${label}: ${e.message}`);
      console.log(`${label} failed (${e.message}) — retry ${i}`);
      await sleep(1500 * i);
    }
  }
}

const local = READ(".ollin-questions.json");
const PREFIX = /^\s*(?:Q\s*)?\d+(?:\.\d+)*\s*[\.\)]\s*/;
const FR_QUIZ = "pq-local-course-1795907729342-pe141-1-1-basic-french-i-e12";
const FR_INSTR = "Mettez la phrase au passé composé : ";

const fixes = [];
for (const q of local) {
  const before = q.question_text || "";
  let after = before.replace(PREFIX, "");
  if (q.quiz_id === FR_QUIZ && q.question_type === "short_answer" && !/passé composé/i.test(after)) {
    after = FR_INSTR + after;
  }
  if (after !== before) fixes.push({ id: q.id, before, after });
}

console.log(`items to fix: ${fixes.length}`);
for (const f of fixes.slice(0, 12)) console.log(" ", JSON.stringify(f.before.slice(0, 70)), "=>", JSON.stringify(f.after.slice(0, 70)));
if (!APPLY) { console.log("dry run only. Add --apply to write changes."); process.exit(0); }

copyFileSync(".ollin-questions.json", ".cache/questions.before-number-strip.json");
const byId = new Map(local.map((q) => [q.id, q]));
for (const f of fixes) byId.get(f.id).question_text = f.after;
writeFileSync(".ollin-questions.json", JSON.stringify(local, null, 2));

const env = loadEnv();
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
let ok = 0, missing = 0;
for (const f of fixes) {
  try {
    const r = await retry(`update ${f.id.slice(-12)}`, () =>
      db.from("questions").update({ question_text: f.after }).eq("id", uuidFrom(f.id)).select("id"));
    if (r.data && r.data.length) ok++; else missing++;
  } catch (e) {
    console.log("  !", f.id, e.message);
  }
}
console.log(`local: fixed ${fixes.length}; supabase: updated ${ok}, missing remote ${missing}`);
