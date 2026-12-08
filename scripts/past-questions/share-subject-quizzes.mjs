#!/usr/bin/env node
/**
 * One quiz per paper, shared by every class that sits the subject.
 *
 * Importing through the app's save route wrote the same paper once per class
 * row: General Psychology exists 24 times with identical questions, each copy
 * linked to a single class. A class therefore only ever saw its own copy — a
 * second paper imported for one class would be invisible to the other 23.
 *
 * This collapses each set of identical copies into one quiz (the fullest copy
 * wins) and links that quiz to every class row of the subject, in the file
 * store and in the database. Different papers of the same subject are kept
 * apart, so a subject with two papers keeps two quizzes.
 *
 * Usage:
 *   node scripts/past-questions/share-subject-quizzes.mjs --dry-run
 *   node scripts/past-questions/share-subject-quizzes.mjs --apply
 */

import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";

const ROOT = process.cwd();
const APPLY = process.argv.includes("--apply");
const read = (n) => JSON.parse(readFileSync(join(ROOT, n), "utf-8"));
const write = (n, v) => writeFileSync(join(ROOT, n), JSON.stringify(v, null, 2));

const quizzes = read(".ollin-quizzes.json");
const questions = read(".ollin-questions.json");
const links = read(".ollin-saved-quizzes.json");
const courses = read(".ollin-courses.json");
const programs = read(".ollin-programs.json");

const uuidFrom = (seed) => {
  const hex = createHash("sha1").update(`ollin-past-questions:${seed}`).digest("hex").slice(0, 32);
  const v = hex.slice(0, 12) + "4" + hex.slice(13, 16) + "8" + hex.slice(17, 32);
  return `${v.slice(0, 8)}-${v.slice(8, 12)}-${v.slice(12, 16)}-${v.slice(16, 20)}-${v.slice(20, 32)}`;
};
const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const subjectKey = (id) => {
  const m = /^pq-(.+)-(\d{3})-(\d)-(.+)$/.exec(String(id));
  return m ? `${m[2]}/${m[3]}/${m[4]}` : null;
};

const questionsByQuiz = new Map();
for (const q of questions) {
  if (!questionsByQuiz.has(q.quiz_id)) questionsByQuiz.set(q.quiz_id, []);
  questionsByQuiz.get(q.quiz_id).push(q);
}
const contentHash = (quiz) => {
  const stems = (questionsByQuiz.get(quiz.id) || [])
    .map((q) => norm(q.question_text))
    .sort()
    .join("|");
  return createHash("sha1").update(stems).digest("hex").slice(0, 12);
};

const pq = quizzes.filter((q) => String(q.id).startsWith("pq-"));
const groups = new Map(); // subject|contentHash → copies
for (const quiz of pq) {
  const subject = subjectKey(quiz.id);
  if (!subject) continue;
  const key = `${subject}|${contentHash(quiz)}`;
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(quiz);
}

const linkKey = (quizId, courseId) => `${quizId}|${courseId}`;
const existingLinks = new Set(links.map((l) => linkKey(l.quiz_id, l.course_id)));
const removeQuizIds = new Set();
const addLinks = [];
let groupsCollapsed = 0;

for (const [, copies] of groups) {
  if (copies.length < 2) continue;
  groupsCollapsed++;
  // The fullest copy survives; ties go to the oldest row so a repair is stable.
  const survivor = copies
    .slice()
    .sort(
      (a, b) =>
        (questionsByQuiz.get(b.id)?.length || 0) - (questionsByQuiz.get(a.id)?.length || 0) ||
        String(a.created_at).localeCompare(String(b.created_at))
    )[0];

  // Every class that sat any copy must keep the survivor.
  const rowIds = new Set();
  for (const copy of copies) {
    if (copy.course_id) rowIds.add(copy.course_id);
    for (const link of links) if (link.quiz_id === copy.id) rowIds.add(link.course_id);
    if (copy.id !== survivor.id) removeQuizIds.add(copy.id);
  }
  for (const courseId of rowIds) {
    const key = linkKey(survivor.id, courseId);
    if (existingLinks.has(key)) continue;
    existingLinks.add(key);
    addLinks.push({ quiz_id: survivor.id, course_id: courseId, saved_at: new Date().toISOString() });
  }
}

console.log(
  `groups with duplicate copies: ${groupsCollapsed} | copies to remove: ${removeQuizIds.size} | ` +
    `class links to add: ${addLinks.length}`
);

if (!APPLY) {
  console.log("dry run — nothing written");
  process.exit(0);
}

// ─── file store ──────────────────────────────────────────────────────
const keptQuizzes = quizzes.filter((q) => !removeQuizIds.has(q.id));
const keptQuestions = questions.filter((q) => !removeQuizIds.has(q.quiz_id));
const keptLinks = links.filter((l) => !removeQuizIds.has(l.quiz_id)).concat(addLinks);
write(".ollin-quizzes.json", keptQuizzes);
write(".ollin-questions.json", keptQuestions);
write(".ollin-saved-quizzes.json", keptLinks);
console.log(
  `local: quizzes ${quizzes.length} → ${keptQuizzes.length}, questions ${questions.length} → ` +
    `${keptQuestions.length}, links ${links.length} → ${keptLinks.length}`
);

// ─── database ────────────────────────────────────────────────────────
const env = {};
for (const line of readFileSync(join(ROOT, ".env.local"), "utf-8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) env[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
}
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

const removedUuids = [...removeQuizIds].map(uuidFrom);
for (let i = 0; i < removedUuids.length; i += 50) {
  const chunk = removedUuids.slice(i, i + 50);
  const { error: qe } = await db.from("questions").delete().in("quiz_id", chunk);
  if (qe) console.log(`questions delete: ${qe.message}`);
  const { error: le } = await db.from("saved_quizzes").delete().in("quiz_id", chunk);
  if (le) console.log(`links delete: ${le.message}`);
  const { error: ze } = await db.from("quizzes").delete().in("id", chunk);
  if (ze) console.log(`quizzes delete: ${ze.message}`);
}
console.log(`database: ${removedUuids.length} duplicate quiz(zes) removed`);
