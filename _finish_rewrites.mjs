import { readFileSync, existsSync } from "node:fs";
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
const applied = READ(".cache/rewrite-applied.json");
const remoteIds = applied.deleted_ids.map(uuidFrom);
let stillThere = [];
for (let i = 0; i < remoteIds.length; i += 50) {
  const r = await retry("select", () => db.from("questions").select("id").in("id", remoteIds.slice(i, i + 50)));
  stillThere.push(...(r.data || []).map((x) => x.id));
}
console.log("delete ids still in supabase:", stillThere.length);
if (stillThere.length) {
  let deleted = 0;
  for (let i = 0; i < stillThere.length; i += 25) {
    const chunk = stillThere.slice(i, i + 25);
    const r = await retry("delete", () => db.from("questions").delete().in("id", chunk).select("id"));
    deleted += (r.data || []).length;
  }
  console.log("deleted now:", deleted);
}
const { count } = await retry("count", () => db.from("questions").select("id", { count: "exact", head: true }));
console.log("supabase total questions:", count);
const ids = READ(".cache/review-index.json");
const plan = READ(".cache/rewrite-plan.json");
plan["11"] = "DELETE";
let notRewritten = [];
for (let n = 1; n <= 211; n++) {
  const spec = plan[String(n)];
  if (spec === "DELETE") continue;
  const r = await retry("check", () => db.from("questions").select("question_text").eq("id", uuidFrom(ids[n - 1])).maybeSingle());
  if (!r.data || r.data.question_text !== spec.q) notRewritten.push(n);
}
console.log("rewritten rows not matching in supabase:", notRewritten);
