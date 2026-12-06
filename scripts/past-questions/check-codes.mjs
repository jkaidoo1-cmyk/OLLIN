#!/usr/bin/env node
/** Does each quiz's set of course rows share one course-code number? */

import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const read = (n) => JSON.parse(readFileSync(join(ROOT, n), "utf-8"));
const quizzes = read(".ollin-quizzes.json").filter((q) => String(q.id).startsWith("pq-"));
const links = read(".ollin-saved-quizzes.json");
const courses = read(".ollin-courses.json");
const programs = read(".ollin-programs.json");

const courseById = new Map(courses.map((c) => [c.id, c]));
const programById = new Map(programs.map((p) => [p.id, p]));
const quizById = new Map(quizzes.map((q) => [q.id, q]));
const numOf = (code) => (String(code || "").match(/(\d{2,3})\s*$/) || [])[1] || null;
const label = (q) => String(q.title || "").replace(/\s+—\s+Past Questions$/, "");

const perQuiz = new Map();
for (const l of links) {
  if (!quizById.has(l.quiz_id)) continue;
  const c = courseById.get(l.course_id);
  if (!c) continue;
  if (!perQuiz.has(l.quiz_id)) perQuiz.set(l.quiz_id, []);
  perQuiz.get(l.quiz_id).push(c);
}

let mixed = 0;
const examples = [];
for (const [id, rows] of perQuiz) {
  const nums = new Set(rows.map((r) => numOf(r.code)).filter(Boolean));
  if (nums.size > 1) {
    mixed++;
    examples.push({
      title: label(quizById.get(id)),
      codes: rows.map((r) => `${r.code || "-"}(${programById.get(r.program_id)?.code})`).join(", "),
    });
  }
}
console.log(`quizzes attached to rows with more than one code number: ${mixed}/${perQuiz.size}`);
for (const e of examples.slice(0, 30)) console.log(`  ${e.title}: ${e.codes}`);

let noCode = 0;
for (const rows of perQuiz.values()) for (const r of rows) if (!r.code) noCode++;
console.log(`\nquiz copies on code-less course rows: ${noCode}`);

let dupProg = 0;
for (const [id, rows] of perQuiz) {
  const byProg = new Map();
  for (const r of rows) byProg.set(r.program_id, (byProg.get(r.program_id) || 0) + 1);
  for (const [, n] of byProg) if (n > 1) dupProg++;
}
console.log(`quizzes appearing more than once inside one programme: ${dupProg}`);
