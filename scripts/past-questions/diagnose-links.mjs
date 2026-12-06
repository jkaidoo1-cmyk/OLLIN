#!/usr/bin/env node
/** What is wrong with the current quiz→course links, in numbers. */

import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const read = (n) => JSON.parse(readFileSync(join(ROOT, n), "utf-8"));

const quizzes = read(".ollin-quizzes.json").filter((q) => String(q.id).startsWith("pq-"));
const links = read(".ollin-saved-quizzes.json");
const courses = read(".ollin-courses.json");
const programs = read(".ollin-programs.json");

const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
const courseById = new Map(courses.map((c) => [c.id, c]));
const programById = new Map(programs.map((p) => [p.id, p]));
const quizById = new Map(quizzes.map((q) => [q.id, q]));
const title = (q) => String(q.title || "").replace(/\s+—\s+Past Questions$/, "");

const pqLinks = links.filter((l) => quizById.has(l.quiz_id));
console.log(`pq links: ${pqLinks.length} across ${quizzes.length} quizzes`);

// 1. Links that landed on a course row whose name is not the quiz's subject.
const mismatched = [];
for (const link of pqLinks) {
  const quiz = quizById.get(link.quiz_id);
  const course = courseById.get(link.course_id);
  if (!course) {
    mismatched.push({ kind: "missing course", quiz: title(quiz) });
    continue;
  }
  if (norm(title(quiz)) !== norm(course.name)) {
    mismatched.push({ kind: "name", quiz: title(quiz), course: course.name, code: course.code });
  }
}
console.log(`\nlinks on a course whose name is not the quiz subject: ${mismatched.length}`);
for (const m of mismatched.slice(0, 20)) console.log(`  ${m.quiz}  →  ${m.course ?? ""} ${m.code ?? ""} (${m.kind})`);

// 2. Quizzes sitting on a code-less row while the programme has a coded row
//    for the same course name and term — the student sees it twice.
const shadow = [];
for (const link of pqLinks) {
  const course = courseById.get(link.course_id);
  if (!course || course.code) continue;
  const twin = courses.find(
    (c) =>
      c.id !== course.id &&
      c.program_id === course.program_id &&
      c.code &&
      norm(c.name) === norm(course.name) &&
      (c.year ?? null) === (course.year ?? null) &&
      (c.semester ?? null) === (course.semester ?? null)
  );
  if (twin) shadow.push({ program: programById.get(course.program_id)?.code, name: course.name, twin: twin.code });
}
console.log(`\nlinks on a code-less row that duplicates a coded row: ${shadow.length}`);
for (const s of shadow.slice(0, 20)) console.log(`  ${s.program}: ${s.name} (should be ${s.twin})`);

// 3. How far a single quiz spreads: programmes per quiz title.
const spread = new Map();
for (const link of pqLinks) {
  const quiz = quizById.get(link.quiz_id);
  const course = courseById.get(link.course_id);
  if (!course) continue;
  const prog = programById.get(course.program_id)?.code || "?";
  const key = title(quiz);
  if (!spread.has(key)) spread.set(key, new Map());
  spread.get(key).set(quiz.id, prog);
}
const wide = [...spread.entries()]
  .map(([t, m]) => ({ t, ids: new Set(m.keys()).size, progs: new Set(m.values()).size }))
  .sort((a, b) => b.ids - a.ids);
console.log(`\nwidest attachments (quiz copies / programmes):`);
for (const w of wide.slice(0, 15)) console.log(`  ${w.progs} prog  ${w.ids} copies  ${w.t}`);

// 4. Programme coverage: courses per programme vs courses carrying a quiz.
const withQuiz = new Set(pqLinks.map((l) => courseById.get(l.course_id)?.program_id).filter(Boolean));
console.log(`\nprogrammes with at least one quiz: ${withQuiz.size}`);
