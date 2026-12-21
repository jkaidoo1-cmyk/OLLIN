/** Push the three fixed answer keys to Supabase, then print live counts. */
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const env = {};
for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) env[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
}
function uuidFrom(seed) {
  const hex = createHash("sha1").update(`ollin-past-questions:${seed}`).digest("hex").slice(0, 32);
  const v = hex.slice(0, 12) + "4" + hex.slice(13, 16) + "8" + hex.slice(17, 32);
  return `${v.slice(0, 8)}-${v.slice(8, 12)}-${v.slice(12, 16)}-${v.slice(16, 20)}-${v.slice(20, 32)}`;
}
const qs = JSON.parse(readFileSync(".ollin-questions.json", "utf8"));
const FM = "pq-local-course-1796081353306-fluidmechanics-2-2-fluid-mechanics-22-q";
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
for (const n of ["137", "312", "449"]) {
  const q = qs.find((x) => x.id === FM + n);
  let ok = false;
  for (let i = 0; i < 6; i++) {
    const { error } = await db.from("questions").update({ correct_answer: q.correct_answer }).eq("id", uuidFrom(q.id));
    if (!error) { ok = true; break; }
    console.log("retry", error.message);
    await new Promise((r) => setTimeout(r, 2500));
  }
  console.log(n, q.correct_answer, q.answer_key, ok ? "updated" : "FAILED");
}
const { count, error } = await db.from("questions").select("id", { count: "exact", head: true }).eq("quiz_id", "487ef310-7da9-402c-83df-5fccee5a2865");
console.log("fluid db count:", count, error ? error.message : "");
