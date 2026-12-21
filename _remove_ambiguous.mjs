/**
 * Remove questions that cannot be answered without missing context
 * (question X above, missing figure/table, missing scenario, truncated stem).
 * Removes from the local store and from Supabase, after saving a backup.
 * Run with --apply to make changes; default is a dry run.
 */
import { readFileSync, writeFileSync, copyFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const APPLY = process.argv.includes("--apply");
const READ = (n) => JSON.parse(readFileSync(n, "utf8"));
function loadEnv() {
  const env = {};
  for (const name of [".env.local", ".env"]) {
    if (!existsSync(name)) continue;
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

const plan = READ(".cache/removal-plan.json");
const questions = READ(".ollin-questions.json");
const localIds = new Set(questions.map((q) => q.id));
const missingLocal = plan.filter((p) => !localIds.has(p.id));
if (missingLocal.length) throw new Error(`plan has ${missingLocal.length} ids not in local store`);
const remoteIds = plan.map((p) => uuidFrom(p.id));

// Does Supabase hold these questions, and do any have attempt answers?
let remoteFound = 0;
for (let i = 0; i < remoteIds.length; i += 50) {
  const chunk = remoteIds.slice(i, i + 50);
  const r = await retry("select questions", () => db.from("questions").select("id").in("id", chunk));
  remoteFound += (r.data || []).length;
}
const attempted = [];
for (let i = 0; i < remoteIds.length; i += 50) {
  const chunk = remoteIds.slice(i, i + 50);
  const r = await retry("select attempt_answers", () => db.from("attempt_answers").select("question_id").in("question_id", chunk));
  for (const row of r.data || []) attempted.push(row.question_id);
}
console.log(`plan: ${plan.length} questions; remote found: ${remoteFound}/${plan.length}; attempt_answers rows: ${attempted.length}`);
if (attempted.length) {
  const ids = new Set(attempted);
  for (const p of plan.filter((x) => ids.has(uuidFrom(x.id)))) console.log("  attempted:", p.quiz_title, "#" + p.order_index, p.text);
}
if (!APPLY) {
  console.log("dry run only. Add --apply to delete.");
  process.exit(0);
}

// Backup before changing anything.
copyFileSync(".ollin-questions.json", ".cache/ollin-questions.before-ambiguous-removal.json");
writeFileSync(".cache/ambiguous-removed-backup.json", JSON.stringify({ removed_at: new Date().toISOString(), questions: questions.filter((q) => plan.some((p) => p.id === q.id)) }, null, 2));

// Local store.
const removeSet = new Set(plan.map((p) => p.id));
const kept = questions.filter((q) => !removeSet.has(q.id));
writeFileSync(".ollin-questions.json", JSON.stringify(kept, null, 2));
console.log(`local: removed ${questions.length - kept.length}; now ${kept.length} questions`);

// Supabase.
let deleted = 0;
for (let i = 0; i < remoteIds.length; i += 50) {
  const chunk = remoteIds.slice(i, i + 50);
  const r = await retry("delete questions", () => db.from("questions").delete().in("id", chunk).select("id"));
  deleted += (r.data || []).length;
}
console.log(`supabase: deleted ${deleted} questions`);
