/**
 * Apply the rewrite plan: rewrite salvageable questions and delete the rest.
 * Works on the local questions store and Supabase.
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

const plan = READ(".cache/rewrite-plan.json");
plan["11"] = "DELETE";
const ids = READ(".cache/review-index.json");
const local = READ(".ollin-questions.json");
copyFileSync(".ollin-questions.json", ".cache/questions.before-rewrite.json");

const delLocal = new Set();
const remoteDeletes = [];
let rewritten = 0;
const missing = [];
for (let n = 1; n <= 211; n++) {
  const id = ids[n - 1];
  const spec = plan[String(n)];
  if (!spec) throw new Error(`no spec for ${n}`);
  const idx = local.findIndex((q) => q.id === id);
  if (idx === -1) { missing.push(n); continue; }
  if (spec === "DELETE") {
    delLocal.add(id);
    remoteDeletes.push(uuidFrom(id));
  } else {
    const q = local[idx];
    q.question_text = spec.q;
    if (spec.a !== undefined) { q.correct_answer = spec.a; q.answer_key = spec.a; }
    if (spec.e !== undefined) q.explanation = spec.e;
    const patch = { question_text: spec.q };
    if (spec.a !== undefined) patch.correct_answer = spec.a;
    if (spec.e !== undefined) patch.explanation = spec.e;
    await retry(`update ${n}`, () => db.from("questions").update(patch).eq("id", uuidFrom(id)));
    rewritten++;
  }
}
if (missing.length) throw new Error(`local missing ids at index: ${missing}`);

const kept = local.filter((q) => !delLocal.has(q.id));
writeFileSync(".ollin-questions.json", JSON.stringify(kept, null, 2));
console.log(`local: rewrote ${rewritten}; deleted ${delLocal.size}; now ${kept.length} questions`);

let deleted = 0;
for (let i = 0; i < remoteDeletes.length; i += 50) {
  const chunk = remoteDeletes.slice(i, i + 50);
  const r = await retry("delete questions", () => db.from("questions").delete().in("id", chunk).select("id"));
  deleted += (r.data || []).length;
}
console.log(`supabase: deleted ${deleted}/${remoteDeletes.length}`);

// Verification: total remote count and a sample rewritten row.
const { count } = await db.from("questions").select("id", { count: "exact", head: true });
console.log(`supabase total questions: ${count}`);
const rs = uuidFrom(ids[161]); // capacitor C1/C2 rewrite
const { data } = await db.from("questions").select("question_text,correct_answer").eq("id", rs).maybeSingle();
console.log("sample rewritten:", data?.question_text?.slice(0, 80), "|", data?.correct_answer);
writeFileSync(".cache/rewrite-applied.json", JSON.stringify({ applied_at: new Date().toISOString(), rewritten, deleted: delLocal.size, deleted_ids: [...delLocal] }, null, 1));
