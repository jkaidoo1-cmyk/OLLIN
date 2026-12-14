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
 *   node scripts/past-questions/sync-supabase.mjs --create-courses  (add catalogue rows first)
 *   node scripts/past-questions/sync-supabase.mjs --links-only      (re-link, no quiz/question writes)
 */

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const ROOT = process.cwd();
const DRY_RUN = process.argv.includes("--dry-run");
const LOCAL_ONLY = process.argv.includes("--local");
/** Add catalogue rows the local store has and the database lacks. */
const CREATE_COURSES = process.argv.includes("--create-courses");
/** Skip the quizzes/questions writes and only refresh the course links. */
const LINKS_ONLY = process.argv.includes("--links-only");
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

/** Read every row: PostgREST returns at most 1000 per request by default. */
async function fetchAll(db, table, columns) {
  const rows = [];
  // Small pages and more tries: a big read is the request this network drops.
  const PAGE = 300;
  for (let from = 0; ; from += PAGE) {
    let data = null;
    for (let attempt = 1; attempt <= 10; attempt += 1) {
      const result = await db.from(table).select(columns).range(from, from + PAGE - 1);
      if (!result.error) {
        data = result.data;
        break;
      }
      const retryable = /fetch failed|timeout|network|ECONN|terminated/i.test(result.error.message);
      if (!retryable || attempt === 10) throw new Error(`${table}: ${result.error.message}`);
      console.log(`${table} ${from}: ${result.error.message} — retrying`);
      await new Promise((r) => setTimeout(r, 1000 * attempt));
    }
    rows.push(...(data || []));
    if (!data || data.length < PAGE) return rows;
  }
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
    const knownCourses = new Set(localCourses.map((c) => c.id));
    // Reconcile rather than append: a quiz may only stay attached to a course
    // row that exists. Every row counts, with or without a code — see above.
    // Repeated imports left several copies of one paper on the same course, so
    // only the fullest copy of each title is linked; the class sees one entry.
    const countByQuiz = new Map();
    for (const q of allQuestions) countByQuiz.set(q.quiz_id, (countByQuiz.get(q.quiz_id) || 0) + 1);
    const bestByCourseTitle = new Map();
    for (const q of quizzes) {
      if (!q.course_id || !knownCourses.has(q.course_id)) continue;
      const key = `${q.course_id}|${String(q.title || "").trim().toLowerCase()}`;
      const seen = bestByCourseTitle.get(key);
      if (!seen || (countByQuiz.get(q.id) || 0) > (countByQuiz.get(seen.id) || 0)) {
        bestByCourseTitle.set(key, q);
      }
    }
    const wanted = [...bestByCourseTitle.values()].map((q) => ({
      quiz_id: q.id,
      course_id: q.course_id,
      saved_at: new Date().toISOString(),
    }));
    const kept = existing.filter((l) => !String(l.quiz_id).startsWith("pq-"));
    console.log(
      `local links: ${existing.length} → ${kept.length + wanted.length} ` +
        `(removed ${existing.length - kept.length}, added ${wanted.length})`
    );
    if (!DRY_RUN) {
      writeFileSync(path, JSON.stringify([...kept, ...wanted], null, 2));
      console.log(`wrote ${kept.length + wanted.length} links to .ollin-saved-quizzes.json`);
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

  const remoteCourses = await fetchAll(db, "courses", "id,program_id,name,year,semester,code");
  const courseKey = (programId, name, year, semester) =>
    `${programId || ""}|${normName(name)}|${year ?? ""}|${semester ?? ""}`;
  const localCourseById = new Map(localCourses.map((c) => [c.id, c]));
  const courseProgramId = (course) => {
    const code = String(programCodeById.get(course.program_id) || "").toUpperCase();
    return code ? programIdByCode.get(code) || null : null;
  };

  const courseIndex = new Map();
  const indexCourses = (rows) => {
    courseIndex.clear();
    for (const course of rows) {
      const key2 = courseKey(course.program_id, course.name, course.year, course.semester);
      const bucket = courseIndex.get(key2) || [];
      bucket.push({ id: course.id, code: course.code || null });
      courseIndex.set(key2, bucket);
    }
  };
  indexCourses(remoteCourses || []);

  // A quiz can only sit under a course that exists in the database. The local
  // catalogue has courses the deployed one is missing, so --create-courses
  // copies exactly those rows across (id derived from the combination, so a
  // re-run replaces rather than duplicates).
  if (CREATE_COURSES) {
    const missing = new Map();
    for (const quiz of quizzes) {
      const local = quiz.course_id ? localCourseById.get(quiz.course_id) : null;
      if (!local) continue;
      const programId = courseProgramId(local);
      if (!programId) continue;
      const key2 = courseKey(programId, local.name, local.year, local.semester);
      if (courseIndex.get(key2)?.length) continue;
      if (!missing.has(key2)) {
        missing.set(
          key2,
          pick(
            {
              id: uuidFrom(`course:${key2}`),
              // Course codes are unique in the database but repeated across
              // programmes in the local catalogue, so a created row has none.
              code: null,
              name: local.name,
              description: local.description ?? null,
              department: local.department ?? null,
              program_id: programId,
              year: local.year ?? null,
              semester: local.semester ?? null,
              created_by: null,
              created_at: local.created_at ?? new Date().toISOString(),
              updated_at: new Date().toISOString(),
            },
            [
              "id", "code", "name", "description", "department", "program_id",
              "year", "semester", "created_by", "created_at", "updated_at",
            ]
          )
        );
      }
    }
    console.log(`courses to create: ${missing.size}`);
    if (!DRY_RUN && missing.size > 0) {
      for (const row of missing.values()) {
        await upsert(db, "courses", row, { onConflict: "id" }, `course ${row.name}`);
      }
    }
    if (!DRY_RUN) {
      indexCourses(await fetchAll(db, "courses", "id,program_id,name,year,semester,code"));
    }
  }

  /**
   * The database row for one local course row.
   *
   * Duplicate catalogue rows for the same programme, course and term are
   * interchangeable, except that a coded row is the real offering: the
   * code-less one must never be chosen over it. A course without a published
   * code is still a course the class takes — the Uhall timetables only carry
   * codes for the semesters they publish, so every second-semester course has
   * none — so a code-less row is a valid target.
   */
  const dbCourseFor = (localCourse) => {
    if (!localCourse) return null;
    const programCode = String(programCodeById.get(localCourse.program_id) || "").toUpperCase();
    const programId = programCode ? programIdByCode.get(programCode) : null;
    const candidates = (
      programId
        ? courseIndex.get(
            courseKey(programId, localCourse.name, localCourse.year, localCourse.semester)
          ) || []
        : []
    )
      .slice()
      .sort((a, b) => Number(Boolean(b.code)) - Number(Boolean(a.code)));
    return candidates[0]?.id ?? null;
  };

  const unresolved = [];
  const quizRows = quizzes.map((quiz) => {
    const localCourse = quiz.course_id ? localCourseById.get(quiz.course_id) : null;
    const courseId = dbCourseFor(localCourse);
    if (localCourse && !courseId) {
      unresolved.push({
        programme: String(programCodeById.get(localCourse.program_id) || "?"),
        course: localCourse.name,
        year: localCourse.year,
        semester: localCourse.semester,
        candidates: 0,
        reason: "no matching course row",
      });
    }
    return pick(
      { ...quiz, id: uuidFrom(quiz.id), host_id: fallbackHost, course_id: courseId },
      QUIZ_COLUMNS
    );
  });

  // Test quizzes groups by the admin's saved quiz↔course links, so a quiz
  // without one is invisible to students however well it is stored. Repeated
  // imports left several copies of the same paper on one course, so each
  // course keeps only the fullest copy of a title instead of listing three.
  const countByQuizId = new Map();
  for (const q of allQuestions) {
    const key = String(q.quiz_id);
    countByQuizId.set(key, (countByQuizId.get(key) || 0) + 1);
  }
  const bestByCourseTitle = new Map();
  quizzes.forEach((quiz, index) => {
    const row = quizRows[index];
    if (!row.course_id) return;
    const key = `${row.course_id}|${String(quiz.title || "").trim().toLowerCase()}`;
    const count = countByQuizId.get(quiz.id) || 0;
    const seen = bestByCourseTitle.get(key);
    if (!seen || count > seen.count) {
      bestByCourseTitle.set(key, { quiz_id: row.id, course_id: row.course_id, count });
    }
  });
  const links = [...bestByCourseTitle.values()].map(({ quiz_id, course_id }) => ({
    quiz_id,
    course_id,
  }));
  const quizIds = new Set(quizzes.map((q) => q.id));

  // A saved quiz belongs to every class that takes the course, not just the
  // class it was filed against: the local link list already holds one entry per
  // class row. Only the primary course above reaches the database otherwise, so
  // the sibling classes never see the quiz. Map each local link to its database
  // row and add the ones the primary link missed.
  const localLinksPath = join(ROOT, ".ollin-saved-quizzes.json");
  const localLinks = existsSync(localLinksPath)
    ? JSON.parse(readFileSync(localLinksPath, "utf-8"))
    : [];
  const linkSeen = new Set(links.map((l) => `${l.quiz_id}|${l.course_id}`));
  let siblingLinks = 0;
  for (const link of localLinks) {
    if (!quizIds.has(link.quiz_id)) continue;
    const courseId = dbCourseFor(localCourseById.get(link.course_id));
    if (!courseId) continue;
    const quizId = uuidFrom(link.quiz_id);
    const key = `${quizId}|${courseId}`;
    if (linkSeen.has(key)) continue;
    linkSeen.add(key);
    links.push({ quiz_id: quizId, course_id: courseId });
    siblingLinks++;
  }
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
  console.log(`course links: ${links.length} (${siblingLinks} for sibling classes)`);
  console.log(`owning admin: ${fallbackHost}`);
  if (unresolved.length > 0) {
    console.log(`not attached to a course: ${unresolved.length}`);
    const groups = new Map();
    for (const miss of unresolved) {
      const key = `${miss.programme} · ${miss.course} · Y${miss.year} S${miss.semester} · ${miss.reason}`;
      groups.set(key, (groups.get(key) || 0) + 1);
    }
    for (const [key, count] of groups) console.log(`  · ${key} (${count})`);
  }

  if (DRY_RUN) {
    console.log("dry run — nothing written");
    return;
  }

  if (!LINKS_ONLY) {
    for (let i = 0; i < quizRows.length; i += QUIZ_CHUNK) {
      const chunk = quizRows.slice(i, i + QUIZ_CHUNK);
      await upsert(db, "quizzes", chunk, { onConflict: "id" }, `quizzes ${i}`);
      console.log(`quizzes ${i + chunk.length}/${quizRows.length}`);
    }
  }

  // The link table is what students actually see, so it is reconciled: every
  // past-question link is cleared first, then the current allocation is written.
  // A link that no longer qualifies (the class has no course code, or the quiz
  // moved) would otherwise linger and keep showing the quiz there.
  const quizUuids = quizRows.map((q) => q.id);
  for (let i = 0; i < quizUuids.length; i += QUIZ_CHUNK) {
    const chunk = quizUuids.slice(i, i + QUIZ_CHUNK);
    const { error } = await db.from("saved_quizzes").delete().in("quiz_id", chunk);
    if (error) throw new Error(`saved_quizzes clear: ${error.message}`);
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

  for (let i = 0; !LINKS_ONLY && i < questionRows.length; i += QUESTION_CHUNK) {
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
