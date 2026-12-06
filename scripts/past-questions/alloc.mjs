#!/usr/bin/env node
/**
 * Allocate past-question quizzes only to classes that are actually offering the
 * course this semester, and only where the site has a course code for it.
 *
 * A quiz is copied onto the course rows of every programme that teaches the
 * same subject. That copy is only legitimate when the programme's own row for
 * the course carries a code (the course is registered on the site) and the row
 * sits in the same year and semester the paper was sat in. Title similarity
 * alone produced copies on code-less rows ("— Basic French II") and on the
 * wrong numbered variant, so those links are dropped here.
 *
 * Only the links are pruned: the quiz and its questions stay in both stores,
 * invisible until a class with a course code picks them up, so nothing has to be
 * regenerated if those courses are coded later.
 *
 *   node scripts/past-questions/alloc.mjs --dry-run
 *   node scripts/past-questions/alloc.mjs --apply
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const ROOT = process.cwd();
const APPLY = process.argv.includes("--apply");

const ROMAN = { i: "1", ii: "2", iii: "3", iv: "4", v: "5", vi: "6" };
const words = (text) =>
  String(text || "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .map((w) => ROMAN[w] || w)
    .filter((w) => w && w !== "and" && w !== "the" && w !== "of")
    .join(" ");

const read = (n) => JSON.parse(readFileSync(join(ROOT, n), "utf-8"));
const write = (n, v) => writeFileSync(join(ROOT, n), JSON.stringify(v, null, 2));

function loadEnv() {
  for (const name of [".env.local", ".env"]) {
    const path = join(ROOT, name);
    if (!existsSync(path)) continue;
    const env = {};
    for (const line of readFileSync(path, "utf-8").split(/\r?\n/)) {
      const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (m) env[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
    }
    return env;
  }
  throw new Error("No .env.local or .env found");
}

function uuidFrom(seed) {
  const hex = createHash("sha1").update(`ollin-past-questions:${seed}`).digest("hex").slice(0, 32);
  const v = hex.slice(0, 12) + "4" + hex.slice(13, 16) + "8" + hex.slice(17, 32);
  return `${v.slice(0, 8)}-${v.slice(8, 12)}-${v.slice(12, 16)}-${v.slice(16, 20)}-${v.slice(20, 32)}`;
}

const quizzes = read(".ollin-quizzes.json");
const questions = read(".ollin-questions.json");
const links = read(".ollin-saved-quizzes.json");
const courses = read(".ollin-courses.json");
const programs = read(".ollin-programs.json");
const courseById = new Map(courses.map((c) => [c.id, c]));
const programById = new Map(programs.map((p) => [p.id, p]));
const subject = (quiz) => String(quiz.title || "").replace(/\s+—\s+Past Questions$/, "");

/** Why this copy is not a real class offering, or null when it is. */
function defect(quiz) {
  const row = quiz.course_id ? courseById.get(quiz.course_id) : null;
  if (!row) return "no course row";
  if (!row.code) return "course row has no code";
  if (words(subject(quiz)) !== words(row.name)) return "wrong course";
  if (quiz.level !== undefined && row.year !== undefined && Number(quiz.level) !== Number(row.year))
    return "wrong year";
  if (quiz.semester !== undefined && row.semester !== undefined && Number(quiz.semester) !== Number(row.semester))
    return "wrong semester";
  return null;
}

const kept = [];
const dropped = [];
for (const quiz of quizzes) {
  if (!String(quiz.id).startsWith("pq-")) continue;
  const why = defect(quiz);
  if (why) dropped.push({ quiz, why });
  else kept.push(quiz);
}

console.log(`kept: ${kept.length}   dropped: ${dropped.length}\n`);
const reasons = new Map();
for (const d of dropped) reasons.set(d.why, (reasons.get(d.why) || 0) + 1);
for (const [why, n] of reasons) console.log(`  ${why}: ${n}`);

// Which subjects lose every copy, so the gap is visible rather than silent.
const keptSubjects = new Set(kept.map((q) => words(subject(q))));
const lost = new Map();
for (const d of dropped) {
  const s = subject(d.quiz);
  if (keptSubjects.has(words(s))) continue;
  lost.set(s, (lost.get(s) || 0) + 1);
}
console.log(`\nsubjects with no class left to show them: ${lost.size}`);
for (const [s, n] of [...lost].sort((a, b) => b[1] - a[1])) console.log(`  ${s} (${n} copies)`);

console.log("\ndropped copies by subject and programme:");
const bySubject = new Map();
for (const d of dropped) {
  const row = d.quiz.course_id ? courseById.get(d.quiz.course_id) : null;
  const prog = row ? programById.get(row.program_id)?.code || "?" : "?";
  const key = `${subject(d.quiz)} · ${prog}`;
  bySubject.set(key, (bySubject.get(key) || 0) + 1);
}
for (const [key, n] of [...bySubject].slice(0, 40)) console.log(`  ${key} (${n})`);

if (!APPLY) {
  console.log("\ndry run — nothing written");
  process.exit(0);
}

const deadIds = new Set(dropped.map((d) => d.quiz.id));
const keptIds = new Set(kept.map((q) => q.id));

write(
  ".ollin-saved-quizzes.json",
  links.filter((l) => keptIds.has(l.quiz_id) || !String(l.quiz_id).startsWith("pq-"))
);
console.log(`\nlocal store: ${deadIds.size} copies unlinked (quizzes kept)`);

const env = loadEnv();
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
const uuids = [...deadIds].map(uuidFrom);
for (let i = 0; i < uuids.length; i += 50) {
  const chunk = uuids.slice(i, i + 50);
  const { error } = await db.from("saved_quizzes").delete().in("quiz_id", chunk);
  if (error) throw new Error(`saved_quizzes: ${error.message}`);
}
console.log(`supabase: ${uuids.length} copies unlinked (quizzes kept)`);
