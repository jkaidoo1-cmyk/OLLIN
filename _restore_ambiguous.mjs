/**
 * Restore the 211 removed questions to the local store and Supabase.
 * Local store is taken from the pre-removal backup.
 */
import { readFileSync, writeFileSync, copyFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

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
const env = loadEnv();
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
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
const QUESTION_COLUMNS = ["id", "quiz_id", "question_text", "question_type", "options", "correct_answer", "explanation", "topic", "difficulty", "marks", "order_index", "created_at", "figure", "preamble"];
const pick = (row, cols) => Object.fromEntries(cols.filter((c) => row[c] !== undefined).map((c) => [c, row[c]]));

const backup = READ(".cache/ambiguous-removed-backup.json").questions;
const local = READ(".ollin-questions.json");
const localIds = new Set(local.map((q) => q.id));
const missing = backup.filter((q) => !localIds.has(q.id));
console.log(`backup: ${backup.length}; missing from local: ${missing.length}`);

// Local store: restore from exact pre-removal snapshot if no later local edit happened.
if (missing.length) {
  copyFileSync(".ollin-questions.json", ".cache/ollin-questions.before-restore.json");
  const restored = [...local, ...missing];
  writeFileSync(".ollin-questions.json", JSON.stringify(restored, null, 2));
  console.log(`local: added ${missing.length}; now ${restored.length} questions`);
} else {
  console.log("local: all backup questions already present");
}

// Check remote quizzes exist and questions are absent.
const quizIds = [...new Set(backup.map((q) => uuidFrom(q.quiz_id)))];
for (let i = 0; i < quizIds.length; i += 50) {
  const r = await retry("select quizzes", () => db.from("quizzes").select("id").in("id", quizIds.slice(i, i + 50)));
  if (i === 0) console.log(`remote quizzes found for ${r.data?.length ?? 0} of first ${Math.min(50, quizIds.length)} ids`);
}
const rows = backup.map((q) => pick({ ...q, id: uuidFrom(q.id), quiz_id: uuidFrom(q.quiz_id) }, QUESTION_COLUMNS));
let inserted = 0;
for (let i = 0; i < rows.length; i += 50) {
  const chunk = rows.slice(i, i + 50);
  const r = await retry("upsert questions", () => db.from("questions").upsert(chunk, { onConflict: "id" }).select("id"));
  inserted += (r.data || []).length;
}
console.log(`supabase: upserted ${inserted}/${rows.length} questions`);

// Verify counts in Supabase for one quiz from the example.
const sample = uuidFrom("pq-local-course-1795907729347-pe151-1-1-applied-electricity-iii");
const { count } = await db.from("questions").select("id", { count: "exact", head: true }).eq("quiz_id", sample);
console.log(`supabase Applied Electricity III question count: ${count}`);
