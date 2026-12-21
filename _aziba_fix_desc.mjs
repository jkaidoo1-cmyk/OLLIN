/** Fix quiz descriptions after cleanup, then push descriptions to Supabase. */
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const READ = (n) => JSON.parse(readFileSync(n, "utf8"));
const WRITE = (n, v) => writeFileSync(n, JSON.stringify(v, null, 2));
const quizzes = READ(".ollin-quizzes.json");
const changed = READ(".cache/loose-changed.json");
const now = new Date().toISOString();
const toPush = [];
for (const id of changed) {
  const quiz = quizzes.find((q) => q.id === id);
  if (!quiz) continue;
  if (id.includes("webprogramming")) {
    quiz.description = "50 questions read from 1 paper (50+ Answered MCQs @AZIBA.pdf (50)) — 1 level, semester 2.";
    quiz.updated_at = now;
    toPush.push(quiz);
    console.log(quiz.title, "|", quiz.description);
    continue;
  }
  const m = quiz.description.match(/^(\d+) questions read from \d+ papers? \((.*)\) — (.*)$/);
  if (!m) continue;
  const total = m[1];
  let parts = m[2].split(/\), /).map((s) => s.replace(/\)$/, ""));
  let otherCount = 0;
  parts = parts.filter((p) => {
    const mm = p.match(/^(.*) \((\d+)$/);
    if (mm && mm[1] === "(other)") { otherCount += Number(mm[2]); return false; }
    return true;
  });
  if (!parts.length) continue;
  const desc = `${total} questions read from ${parts.length} paper${parts.length === 1 ? "" : "s"} (${parts.map((p) => `${p})`).join(", ")}) — ${m[3]}`;
  quiz.description = desc;
  quiz.updated_at = now;
  toPush.push(quiz);
  console.log(quiz.title, "| other", otherCount, "|", desc);
}
WRITE(".ollin-quizzes.json", quizzes);

const env = {};
for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) env[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
}
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
function uuidFrom(seed) {
  const hex = createHash("sha1").update(`ollin-past-questions:${seed}`).digest("hex").slice(0, 32);
  const v = hex.slice(0, 12) + "4" + hex.slice(13, 16) + "8" + hex.slice(17, 32);
  return `${v.slice(0, 8)}-${v.slice(8, 12)}-${v.slice(12, 16)}-${v.slice(16, 20)}-${v.slice(20, 32)}`;
}
let ok = 0;
for (const quiz of toPush) {
  let done = false;
  for (let attempt = 1; attempt <= 6; attempt++) {
    const { error } = await db.from("quizzes").update({ description: quiz.description, updated_at: quiz.updated_at }).eq("id", uuidFrom(quiz.id));
    if (!error) { done = true; break; }
    if (attempt === 6) console.log("error", quiz.title, error.message);
    await new Promise((r) => setTimeout(r, 1000 * attempt));
  }
  if (done) ok++;
}
console.log("supabase quiz descriptions updated", ok, "of", toPush.length);
