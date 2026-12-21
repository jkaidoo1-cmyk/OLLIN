/**
 * Apply the manual question review decisions.
 * Reads .cache/review2/index.json and every .cache/review2/decisions/*.json.
 *   "N": "DELETE"  -> remove question from local store and Supabase
 *   "N": { q?, o?, a?, e? } -> update text/options/answer/explanation
 * Tracks already-applied numbers in .cache/review2/applied.json so re-runs are safe.
 * Usage: node _review_apply.mjs [--apply]   (default is a dry run)
 */
import { readFileSync, writeFileSync, readdirSync, existsSync, copyFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const APPLY = process.argv.includes("--apply");
const READ = (n) => JSON.parse(readFileSync(n, "utf8"));
const WRITE = (n, v) => writeFileSync(n, JSON.stringify(v, null, 2));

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

const index = READ(".cache/review2/index.json");
const applied = existsSync(".cache/review2/applied.json") ? READ(".cache/review2/applied.json") : { delete: [], fix: [] };
const doneDel = new Set(applied.delete);
const doneFix = new Set(applied.fix);

const decisions = {};
const dir = ".cache/review2/decisions";
for (const name of readdirSync(dir).sort()) {
  if (!name.endsWith(".json")) continue;
  for (const [n, spec] of Object.entries(READ(`${dir}/${name}`))) decisions[Number(n)] = spec;
}

const local = READ(".ollin-questions.json");
const byId = new Map(local.map((q, i) => [q.id, i]));
const errors = [];
const dels = []; // { n, id }
const fixes = []; // { n, id, patch, local }

for (const [nStr, spec] of Object.entries(decisions)) {
  const n = Number(nStr);
  const id = index[String(n)];
  if (!id) { errors.push(`${n}: no id in index`); continue; }
  const q = byId.has(id) ? local[byId.get(id)] : null;
  if (spec === "DELETE") {
    if (doneDel.has(n)) continue;
    if (!q) { doneDel.add(n); continue; }
    dels.push({ n, id });
    continue;
  }
  if (doneFix.has(n) && !q) continue;
  if (!q) { errors.push(`${n}: missing for fix`); continue; }
  const patch = {};
  if (spec.q !== undefined) patch.question_text = spec.q;
  if (spec.e !== undefined) patch.explanation = spec.e;
  let options = Array.isArray(q.options) ? q.options : null;
  if (spec.o !== undefined) {
    if (!Array.isArray(spec.o) || spec.o.length < 2) { errors.push(`${n}: bad options`); continue; }
    options = spec.o;
  }
  if (spec.a !== undefined) {
    if (options) {
      const idx = options.indexOf(spec.a);
      if (idx === -1) { errors.push(`${n}: answer "${spec.a}" not in options`); continue; }
      if (spec.o !== undefined) patch.options = options;
      patch.correct_answer = String(idx);
      patch.answer_key = spec.a;
    } else {
      patch.correct_answer = spec.a;
      patch.answer_key = spec.a;
    }
  } else if (spec.o !== undefined) {
    // options changed but answer text not given: keep answer text valid
    const cur = q.answer_key ?? (q.options ? q.options[Number(q.correct_answer)] : "");
    const idx = options.indexOf(cur);
    if (idx === -1) { errors.push(`${n}: options changed but current answer "${cur}" not in new options`); continue; }
    patch.options = options;
    patch.correct_answer = String(idx);
  }
  if (!Object.keys(patch).length) { errors.push(`${n}: empty fix`); continue; }
  // Skip a fix only when the stored question already matches the patch (re-runs are safe).
  const same = Object.entries(patch).every(([k, v]) =>
    Array.isArray(v) ? JSON.stringify(v) === JSON.stringify(q[k]) : q[k] === v);
  if (same) continue;
  fixes.push({ n, id, patch, local: q });
}

console.log(`decisions: ${Object.keys(decisions).length} | delete: ${dels.length} | fix: ${fixes.length} | errors: ${errors.length}`);
for (const e of errors) console.log("  !", e);
if (errors.length) { console.log("fix errors first; nothing applied"); process.exit(1); }
if (!APPLY) { console.log("dry run only. Add --apply to write changes."); process.exit(0); }

const env = loadEnv();
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

if (dels.length || fixes.length) copyFileSync(".ollin-questions.json", ".cache/questions.before-review-fix.json");

// Local fixes
for (const { n, id, patch, local: q } of fixes) {
  Object.assign(q, patch);
}
// Local deletes
const delIds = new Set(dels.map((d) => d.id));
const kept = local.filter((q) => !delIds.has(q.id));
WRITE(".ollin-questions.json", kept);
console.log(`local: fixed ${fixes.length}, deleted ${dels.length}; now ${kept.length} questions`);

// Supabase updates (answer_key is local-only; the remote table has no such column)
const REMOTE_COLUMNS = ["question_text", "options", "correct_answer", "explanation"];
let remoteFixed = 0, remoteDeleted = 0, remoteMissing = 0;
for (const { n, id, patch } of fixes) {
  const remotePatch = Object.fromEntries(Object.entries(patch).filter(([k]) => REMOTE_COLUMNS.includes(k)));
  try {
    const r = await retry(`update ${n}`, () => db.from("questions").update(remotePatch).eq("id", uuidFrom(id)).select("id"));
    if (r.data && r.data.length) remoteFixed++; else remoteMissing++;
  } catch (e) {
    console.log(`  ! ${e.message}`);
  }
}
const remoteIds = dels.map((d) => uuidFrom(d.id));
for (let i = 0; i < remoteIds.length; i += 40) {
  const chunk = remoteIds.slice(i, i + 40);
  const r = await retry("delete", () => db.from("questions").delete().in("id", chunk).select("id"));
  remoteDeleted += (r.data || []).length;
}
console.log(`supabase: updated ${remoteFixed}/${fixes.length} (missing remote ${remoteMissing}), deleted ${remoteDeleted}/${dels.length}`);
// Make sure every question ever marked DELETE is gone from Supabase too (covers a prior partial run).
const allDeleteRemote = [...new Set([...applied.delete, ...dels.map((d) => d.n)])].map((n) => uuidFrom(index[String(n)])).filter(Boolean);
let remoteDeletedAll = 0;
for (let i = 0; i < allDeleteRemote.length; i += 40) {
  const chunk = allDeleteRemote.slice(i, i + 40);
  const r = await retry("delete-all", () => db.from("questions").delete().in("id", chunk).select("id"));
  remoteDeletedAll += (r.data || []).length;
}
console.log(`supabase: remaining review-deleted rows removed: ${remoteDeletedAll} (of ${allDeleteRemote.length} marked)`);

applied.delete = [...new Set([...applied.delete, ...dels.map((d) => d.n), ...[...doneDel]])];
applied.fix = [...new Set([...applied.fix, ...fixes.map((f) => f.n)])];
WRITE(".cache/review2/applied.json", applied);
console.log(`applied totals: delete=${applied.delete.length} fix=${applied.fix.length}`);
