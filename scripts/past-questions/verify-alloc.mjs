#!/usr/bin/env node
/** Verify: no past-question link points at a course without a code. */

import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const ROOT = process.cwd();
const env = {};
for (const name of [".env.local", ".env"]) {
  const path = join(ROOT, name);
  if (!existsSync(path)) continue;
  for (const line of readFileSync(path, "utf-8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) env[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
  }
  break;
}
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

const uuidFrom = (seed) => {
  const hex = createHash("sha1").update(`ollin-past-questions:${seed}`).digest("hex").slice(0, 32);
  const v = hex.slice(0, 12) + "4" + hex.slice(13, 16) + "8" + hex.slice(17, 32);
  return `${v.slice(0, 8)}-${v.slice(8, 12)}-${v.slice(12, 16)}-${v.slice(16, 20)}-${v.slice(20, 32)}`;
};

const quizzes = JSON.parse(readFileSync(join(ROOT, ".ollin-quizzes.json"), "utf-8"))
  .filter((q) => String(q.id).startsWith("pq-"));
const ids = new Set(quizzes.map((q) => uuidFrom(q.id)));

const all = [];
for (let from = 0; ; from += 1000) {
  const { data, error } = await db.from("saved_quizzes").select("quiz_id,course_id").range(from, from + 999);
  if (error) throw new Error(error.message);
  all.push(...(data || []));
  if (!data || data.length < 1000) break;
}
const pqLinks = all.filter((l) => ids.has(l.quiz_id));

const courseIds = [...new Set(pqLinks.map((l) => l.course_id))];
const codes = new Map();
for (let i = 0; i < courseIds.length; i += 200) {
  const { data, error } = await db
    .from("courses")
    .select("id,code,name")
    .in("id", courseIds.slice(i, i + 200));
  if (error) throw new Error(error.message);
  for (const c of data || []) codes.set(c.id, c);
}

const missing = courseIds.filter((id) => !codes.get(id)).length;
const noCode = [...codes.values()].filter((c) => !c.code);
console.log(`past-question links in supabase: ${pqLinks.length}`);
console.log(`distinct courses linked: ${courseIds.length} (missing rows: ${missing})`);
console.log(`linked courses with no code: ${noCode.length}`);
for (const c of noCode.slice(0, 10)) console.log(`  ${c.name}`);
