#!/usr/bin/env node
/**
 * Copy the past-question quizzes from the local file store into Supabase.
 *
 * import.mjs saves through a running server. When that server is the local
 * file-store one (the default on this machine), the quizzes land in
 * .ollin-quizzes.json and never reach the database, so the deployed site
 * shows none of them. This script bridges the two stores.
 *
 * Idempotent: every quiz keeps its `pq-` id, so a re-run replaces the same
 * rows instead of duplicating them.
 *
 * Course mapping: local course ids ("local-course-…") do not exist in the
 * database, so a quiz is attached to the database course with the same
 * programme, name, year and semester, and left unattached (and reported) when
 * that is ambiguous. Programmes are matched by their code (BSC-REN), courses
 * belong to one programme each.
 *
 * Usage:
 *   node scripts/past-questions/sync-supabase.mjs --dry-run
 *   node scripts/past-questions/sync-supabase.mjs
 *   node scripts/past-questions/sync-supabase.mjs --local   (link quizzes in the file store only)
 */

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const ROOT = process.cwd();
const DRY_RUN = process.argv.includes("--dry-run");
const LOCAL_ONLY = process.argv.includes("--local");
const QUIZ_CHUNK = 100;
const QUESTION_CHUNK = 50;

const QUIZ_COLUMNS = [
  "id", "host_id", "title", "description", "share_code", "time_limit_minutes",
  "max_attempts", "show_answers_after", "shuffle_questions", "shuffle_options",
  "passing_score", "starts_at", "ends_at", "status", "course_id", "material_id",
  "created_at", "updated_at",
];
// The file store also keeps answer_key; the questions table has no such column.
const QUESTION_COLUMNS = [
  "id", "quiz_id", "question_text", "question_type", "options", "correct_answer",
  "explanation", "topic", "difficulty", "marks", "order_index", "created_at",
  "figure", "preamble",
];

function loadEnv() {
  for (const name of [".env.local", ".env"]) {
    const path = join(ROOT, name);
    if (!existsSync(path)) continue;
    const env = {};
    for (const line of readFileSync(path, "utf-8").split(/\r?\n/)) {
      const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (!match) continue;
      env[match[1]] = match[2].trim().replace(/^["']|["']$/g, "");
    }
    return env;
  }
  throw new Error("No .env.local or .env found");
}

function readJson(name) {
  const path = join(ROOT, name);
  if (!existsSync(path)) throw new Error(`${name} not found — run the import first`);
  return JSON.parse(readFileSync(path, "utf-8"));
}

/**
 * Postgres rejects NUL characters and unpaired surrogates in text, and one
 * paper's question text contains them. Strip them so the rest of that batch
 * still lands.
 */
const cleanText = (value) => {
  if (typeof value === "string") {
    return value
      .replace(/\u0000/g, "")
      .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/g, "")
      .replace(/(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "");
  }
  // options / figure / preamble are nested, and NUL turns up inside them.
  if (Array.isArray(value)) return value.map(cleanText);
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = cleanText(v);
    return out;
  }
  return value;
};

const pick = (row, columns) => {
  const out = {};
  for (const column of columns) {
    if (row[column] !== undefined) out[column] = cleanText(row[column]);
  }
  return out;
};
const normName = (name) => String(name || "").toLowerCase().replace(/[^a-z0-9]+/g, "");

/**
 * The database keys quizzes and questions by uuid, while the file store uses
 * readable pq-… ids. Deriving the uuid from the id keeps a re-run on the same
 * rows instead of creating a second copy of every quiz.
 */
function uuidFrom(seed) {
  const hex = createHash("sha1")
    .update(`ollin-past-questions:${seed}`)
    .digest("hex")
    .slice(0, 32);
  const v = hex.slice(0, 12) + "4" + hex.slice(13, 16) + "8" + hex.slice(17, 32);
  return `${v.slice(0, 8)}-${v.slice(8, 12)}-${v.slice(12, 16)}-${v.slice(16, 20)}-${v.slice(20, 32)}`;
}

/** One write, retried — this network drops requests mid-run. */
async function upsert(db, table, rows, options, label) {
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    const { error } = await db.from(table).upsert(rows, options);
    if (!error) return;
    const retryable = /fetch failed|timeout|network|ECONN/i.test(error.message);
    if (!retryable || attempt === 4) throw new Error(`${label}: ${error.message}`);
    console.log(`${label}: ${error.message} — retrying`);
    await new Promise((r) => setTimeout(r, 1500 * attempt));
  }
}

async function main() {
  const env = loadEnv();
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase URL / service role key missing from the env file");
  const db = createClient(url, key);

  const allQuizzes = readJson(".ollin-quizzes.json");
  const allQuestions = readJson(".ollin-questions.json");
  const localCourses = readJson(".ollin-courses.json");
  const quizzes = allQuizzes.filter((q) => String(q.id).startsWith("pq-"));
  if (quizzes.length === 0) throw new Error("No pq- quizzes in the local store");

  // File-store mode: the local app reads the same links, so it needs them too.
  if (LOCAL_ONLY) {
    const path = join(ROOT, ".ollin-saved-quizzes.json");
    const existing = existsSync(path) ? JSON.parse(readFileSync(path, "utf-8")) : [];
    const have = new Set(existing.map((l) => `${l.quiz_id}|${l.course_id}`));
    const added = quizzes
      .filter((q) => q.course_id && !have.has(`${q.id}|${q.course_id}`))
      .map((q) => ({ quiz_id: q.id, course_id: q.course_id, saved_at: new Date().toISOString() }));
    console.log(`local links to add: ${added.length} (existing ${existing.length})`);
    if (!DRY_RUN && added.length > 0) {
      writeFileSync(path, JSON.stringify([...existing, ...added], null, 2));
      console.log(`wrote ${existing.length + added.length} links to .ollin-saved-quizzes.json`);
    }
    return;
  }

  const { data: profiles, error: profileError } = await db.from("profiles").select("id,role");
  if (profileError) throw new Error(`profiles: ${profileError.message}`);
  const admin = (profiles || []).find((p) => p.role === "admin");
  if (!admin) throw new Error("No admin profile to own the quizzes");
  const fallbackHost = admin.id;

  const { data: remotePrograms, error: programError } = await db
    .from("programs")
    .select("id,code");
  if (programError) throw new Error(`programs: ${programError.message}`);
  const programIdByCode = new Map();
  for (const program of remotePrograms || []) {
    if (program.code) programIdByCode.set(String(program.code).toUpperCase(), program.id);
  }
  const localPrograms = readJson(".ollin-programs.json");
  const programCodeById = new Map(localPrograms.map((p) => [p.id, p.code]));

  const { data: remoteCourses, error: courseError } = await db
    .from("courses")
    .select("id,program_id,name,year,semester");
  if (courseError) throw new Error(`courses: ${courseError.message}`);
  const courseKey = (programId, name, year, semester) =>
    `${programId || ""}|${normName(name)}|${year ?? ""}|${semester ?? ""}`;
  const courseIndex = new Map();
  for (const course of remoteCourses || []) {
    const key2 = courseKey(course.program_id, course.name, course.year, course.semester);
    const bucket = courseIndex.get(key2) || [];
    bucket.push(course.id);
    courseIndex.set(key2, bucket);
  }
  const localCourseById = new Map(localCourses.map((c) => [c.id, c]));

  const unresolved = [];
  const quizRows = quizzes.map((quiz) => {
    const localCourse = quiz.course_id ? localCourseById.get(quiz.course_id) : null;
    let courseId = null;
    if (localCourse) {
      const programId = programIdByCode.get(
        String(programCodeById.get(localCourse.program_id) || "").toUpperCase()
      );
      const candidates = programId
        ? courseIndex.get(
            courseKey(programId, localCourse.name, localCourse.year, localCourse.semester)
          ) || []
        : [];
      if (candidates.length === 1) courseId = candidates[0];
      else {
        unresolved.push({
          programme: String(programCodeById.get(localCourse.program_id) || "?"),
          course: localCourse.name,
          year: localCourse.year,
          semester: localCourse.semester,
          candidates: candidates.length,
        });
      }
    }
    return pick(
      { ...quiz, id: uuidFrom(quiz.id), host_id: fallbackHost, course_id: courseId },
      QUIZ_COLUMNS
    );
  });

  // Test quizzes groups by the admin's saved quiz↔course links, so a quiz
  // without one is invisible to students however well it is stored.
  const links = quizRows
    .filter((q) => q.course_id)
    .map((q) => ({ quiz_id: q.id, course_id: q.course_id }));

  const quizIds = new Set(quizzes.map((q) => q.id));
  const questionRows = allQuestions
    .filter((q) => quizIds.has(String(q.quiz_id)))
    .map((q) =>
      pick(
        { ...q, id: uuidFrom(q.id), quiz_id: uuidFrom(q.quiz_id) },
        QUESTION_COLUMNS
      )
    );

  console.log(`quizzes: ${quizRows.length} (${quizRows.filter((q) => q.course_id).length} attached to a course)`);
  console.log(`questions: ${questionRows.length}`);
  console.log(`course links: ${links.length}`);
  console.log(`owning admin: ${fallbackHost}`);
  if (unresolved.length > 0) {
    console.log(`not attached to a course: ${unresolved.length}`);
    const groups = new Map();
    for (const miss of unresolved) {
      const key = `${miss.programme} · ${miss.course} · Y${miss.year} S${miss.semester}`;
      groups.set(key, (groups.get(key) || 0) + 1);
    }
    for (const [key, count] of groups) console.log(`  · ${key} (${count})`);
  }

  if (DRY_RUN) {
    console.log("dry run — nothing written");
    return;
  }

  for (let i = 0; i < quizRows.length; i += QUIZ_CHUNK) {
    const chunk = quizRows.slice(i, i + QUIZ_CHUNK);
    await upsert(db, "quizzes", chunk, { onConflict: "id" }, `quizzes ${i}`);
    console.log(`quizzes ${i + chunk.length}/${quizRows.length}`);
  }

  for (let i = 0; i < links.length; i += QUIZ_CHUNK) {
    const chunk = links.slice(i, i + QUIZ_CHUNK);
    await upsert(
      db,
      "saved_quizzes",
      chunk,
      { onConflict: "quiz_id,course_id", ignoreDuplicates: true },
      `saved_quizzes ${i}`
    );
  }
  console.log(`links stored: ${links.length}`);

  for (let i = 0; i < questionRows.length; i += QUESTION_CHUNK) {
    const chunk = questionRows.slice(i, i + QUESTION_CHUNK);
    await upsert(db, "questions", chunk, { onConflict: "id" }, `questions ${i}`);
    if ((i / QUESTION_CHUNK) % 20 === 0) console.log(`questions ${i + chunk.length}/${questionRows.length}`);
  }

  // Verify by share code — the quiz ids in the database are derived uuids.
  const codes = quizRows.map((q) => q.share_code);
  const { data: stored } = await db.from("quizzes").select("id").in("share_code", codes);
  const storedIds = (stored || []).map((r) => r.id);
  let questionCount = 0;
  for (let i = 0; i < storedIds.length; i += 100) {
    const { count } = await db
      .from("questions")
      .select("id", { count: "exact", head: true })
      .in("quiz_id", storedIds.slice(i, i + 100));
    questionCount += count || 0;
  }
  console.log(`stored: ${storedIds.length} quizzes, ${questionCount} questions`);
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
