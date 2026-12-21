/** Remove the 73 re-imported duplicate questions (non-AZIBA) from store + Supabase and rebuild quiz descriptions. */
import { readFileSync, writeFileSync, copyFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const READ = (n) => JSON.parse(readFileSync(n, "utf8"));
const WRITE = (n, v) => writeFileSync(n, JSON.stringify(v, null, 2));
const stemKey = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

copyFileSync(".ollin-questions.json", ".cache/questions.before-aziba-save.json");
copyFileSync(".ollin-quizzes.json", ".cache/quizzes.before-aziba-save.json");
const questions = READ(".ollin-questions.json");
const quizzes = READ(".ollin-quizzes.json");
const extracted = READ(".cache/loose-extracted.json");
const changed = READ(".cache/loose-changed.json");
const since = new Date(Date.now() - 60 * 60000).toISOString();
const recent = questions.filter((q) => q.created_at > since);
const removed = recent.filter((q) => !q.id.includes("webprogramming"));
console.log("recent", recent.length, "removed", removed.length);
const removedIds = new Set(removed.map((q) => q.id));
const kept = questions.filter((q) => !removedIds.has(q.id));
WRITE(".ollin-questions.json", kept);
console.log("store now", kept.length);

// Rebuild descriptions for affected quizzes from remaining questions matched to extracted stems.
const byStem = new Map();
for (const item of extracted) {
  for (const q of item.questions || []) {
    const k = stemKey(q.question);
    if (!k) continue;
    if (!byStem.has(k)) byStem.set(k, []);
    byStem.get(k).push(item.file);
  }
}
const now = new Date().toISOString();
const updatedQuizzes = [];
for (const id of changed) {
  const quiz = quizzes.find((q) => q.id === id);
  if (!quiz) continue;
  if (quiz.id.includes("webprogramming")) continue; // keep AZIBA description
  const mine = kept.filter((q) => q.quiz_id === id);
  const perFile = new Map();
  for (const q of mine) {
    const files = byStem.get(stemKey(q.question_text)) || [];
    const f = files[0] || null;
    const key = f || "(other)";
    perFile.set(key, (perFile.get(key) || 0) + 1);
  }
  const sources = [...perFile.entries()].sort((a, b) => b[1] - a[1]).map(([f, n]) => `${f} (${n})`);
  const desc = `${mine.length} questions read from ${sources.length} paper${sources.length === 1 ? "" : "s"} (${sources.join(", ")}) — ${quiz.description.match(/— (.*)$/)?.[1] || ""}`;
  quiz.description = desc;
  quiz.updated_at = now;
  updatedQuizzes.push(quiz);
  console.log("desc:", quiz.title, "|", desc.slice(0, 130));
}
WRITE(".ollin-quizzes.json", quizzes);

// Supabase: delete removed questions, update quiz descriptions.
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
const uuids = removed.map((q) => uuidFrom(q.id));
let del = 0;
for (let i = 0; i < uuids.length; i += 50) {
  const chunk = uuids.slice(i, i + 50);
  for (let attempt = 1; attempt <= 6; attempt++) {
    const { error, count } = await db.from("questions").delete({ count: "exact" }).in("id", chunk);
    if (!error) { del += count ?? chunk.length; break; }
    if (attempt === 6) console.log("delete error", error.message);
    await new Promise((r) => setTimeout(r, 1000 * attempt));
  }
}
console.log("supabase questions deleted", del, "of", uuids.length);
let qu = 0;
for (const quiz of updatedQuizzes) {
  for (let attempt = 1; attempt <= 6; attempt++) {
    const { error } = await db.from("quizzes").update({ description: quiz.description, updated_at: quiz.updated_at }).eq("id", quiz.id);
    if (!error) { qu++; break; }
    if (attempt === 6) console.log("quiz update error", quiz.id, error.message);
    await new Promise((r) => setTimeout(r, 1000 * attempt));
  }
}
console.log("supabase quizzes updated", qu, "of", updatedQuizzes.length);
