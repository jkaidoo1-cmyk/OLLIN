#!/usr/bin/env node
/**
 * Report how the past-question quizzes are attached to course rows.
 *
 * Grouped by programme, so a quiz that reached a programme it was never filed
 * under in the archive is visible immediately.
 *
 *   node scripts/past-questions/report-links.mjs            (local store)
 *   node scripts/past-questions/report-links.mjs --supabase (database)
 *   node scripts/past-questions/report-links.mjs --quiz pq-…
 */

import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";

const ROOT = process.cwd();
const USE_SUPABASE = process.argv.includes("--supabase");
const ONLY = process.argv.includes("--quiz") ? process.argv[process.argv.indexOf("--quiz") + 1] : null;

const readJson = (name) => JSON.parse(readFileSync(join(ROOT, name), "utf-8"));

function loadEnv() {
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
  return env;
}

async function fetchAll(db, table, columns) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from(table).select(columns).range(from, from + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    rows.push(...(data || []));
    if (!data || data.length < 1000) return rows;
  }
}

function hashUuid(seed) {
  // same derivation the sync uses, kept here only to recognise pq- quizzes
  return null;
}

async function load() {
  if (!USE_SUPABASE) {
    const quizzes = readJson(".ollin-quizzes.json").filter((q) => String(q.id).startsWith("pq-"));
    const links = readJson(".ollin-saved-quizzes.json").filter((l) => String(l.quiz_id).startsWith("pq-"));
    return { quizzes, links, courses: readJson(".ollin-courses.json"), programs: readJson(".ollin-programs.json") };
  }
  const env = loadEnv();
  const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
  const quizzes = (await fetchAll(db, "quizzes", "id,title,share_code")).filter((q) =>
    String(q.share_code || "").startsWith("PQ-")
  );
  const links = await fetchAll(db, "saved_quizzes", "quiz_id,course_id");
  const courses = await fetchAll(db, "courses", "id,code,name,program_id,year,semester");
  const programs = await fetchAll(db, "programs", "id,code,name");
  return { quizzes, links, courses, programs };
}

const { quizzes, links, courses, programs } = await load();
const quizById = new Map(quizzes.map((q) => [q.id, q]));
const courseById = new Map(courses.map((c) => [c.id, c]));
const programById = new Map(programs.map((p) => [p.id, p]));

const programmeLinks = new Map();
for (const link of links) {
  const quiz = quizById.get(link.quiz_id);
  if (!quiz) continue;
  if (ONLY && quiz.id !== ONLY && !String(quiz.id).includes(ONLY)) continue;
  const course = courseById.get(link.course_id);
  const program = course ? programById.get(course.program_id) : null;
  const key = program?.code || "(no programme)";
  if (!programmeLinks.has(key)) programmeLinks.set(key, new Map());
  const inner = programmeLinks.get(key);
  const ckey = `${course?.code || "—"} | ${course?.name || "(missing course)"} | Y${course?.year ?? "?"} S${course?.semester ?? "?"}`;
  inner.set(ckey, (inner.get(ckey) || 0) + 1);
}

console.log(`quizzes: ${quizzes.length} | links: ${links.length}\n`);
for (const [programme, inner] of [...programmeLinks.entries()].sort((a, b) => b[1].size - a[1].size)) {
  console.log(`${programme} — ${[...inner.values()].reduce((a, b) => a + b, 0)} links on ${inner.size} course rows`);
  for (const [course, count] of [...inner.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    console.log(`   ${count}  ${course}`);
  }
  console.log();
}

// The same course title appearing across programmes is what a title-based
// match spreads to; list the biggest spreads so they can be judged.
const byTitle = new Map();
for (const quiz of quizzes) {
  if (ONLY && quiz.id !== ONLY && !String(quiz.id).includes(ONLY)) continue;
  const rows = links
    .filter((l) => l.quiz_id === quiz.id)
    .map((l) => courseById.get(l.course_id))
    .filter(Boolean);
  const progs = new Set(rows.map((c) => programById.get(c.program_id)?.code || "?"));
  const title = String(quiz.title || "").replace(/\s+—\s+Past Questions$/, "");
  const bucket = byTitle.get(title) || [];
  bucket.push(progs.size);
  byTitle.set(title, bucket);
}
const spread = [...byTitle.entries()].filter(([, v]) => Math.max(...v) > 1).sort((a, b) => b[1].length - a[1].length);
console.log(`quiz titles reaching more than one programme: ${spread.length}`);
for (const [title, v] of spread.slice(0, 25)) {
  console.log(`  ${Math.max(...v)} programme(s)  ${title}`);
}
