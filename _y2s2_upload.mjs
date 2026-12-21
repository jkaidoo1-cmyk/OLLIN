/**
 * Push only the newly saved Y2S2 quizzes (from .cache/y2s2-saved.json) to Supabase:
 * quiz rows, their questions, and their saved_quizzes links for every class row.
 * Uses the same id derivation as scripts/past-questions/sync-supabase.mjs.
 */
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const ROOT = process.cwd();
const DRY_RUN = process.argv.includes("--dry-run");
const QUIZ_COLUMNS = [
  "id", "host_id", "title", "description", "share_code", "time_limit_minutes",
  "max_attempts", "show_answers_after", "shuffle_questions", "shuffle_options",
  "passing_score", "starts_at", "ends_at", "status", "course_id", "material_id",
  "created_at", "updated_at",
];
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
const readJson = (n) => JSON.parse(readFileSync(join(ROOT, n), "utf-8"));
const cleanText = (value) => {
  if (typeof value === "string") {
    return value
      .replace(/\u0000/g, "")
      .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/g, "")
      .replace(/(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "");
  }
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
function uuidFrom(seed) {
  const hex = createHash("sha1").update(`ollin-past-questions:${seed}`).digest("hex").slice(0, 32);
  const v = hex.slice(0, 12) + "4" + hex.slice(13, 16) + "8" + hex.slice(17, 32);
  return `${v.slice(0, 8)}-${v.slice(8, 12)}-${v.slice(12, 16)}-${v.slice(16, 20)}-${v.slice(20, 32)}`;
}
async function fetchAll(db, table, columns) {
  const rows = [];
  const PAGE = 300;
  for (let from = 0; ; from += PAGE) {
    let data = null;
    for (let attempt = 1; attempt <= 10; attempt += 1) {
      const result = await db.from(table).select(columns).range(from, from + PAGE - 1);
      if (!result.error) { data = result.data; break; }
      const retryable = /fetch failed|timeout|network|ECONN|terminated/i.test(result.error.message);
      if (!retryable || attempt === 10) throw new Error(`${table}: ${result.error.message}`);
      console.log(`${table} ${from}: ${result.error.message} — retrying`);
      await new Promise((r) => setTimeout(r, 1000 * attempt));
    }
    rows.push(...(data || []));
    if (!data || data.length < PAGE) return rows;
  }
}
async function upsert(db, table, rows, options, label) {
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    const { error } = await db.from(table).upsert(rows, options);
    if (!error) return;
    const retryable = /fetch failed|timeout|network|ECONN/i.test(error.message);
    if (!retryable || attempt === 5) throw new Error(`${label}: ${error.message}`);
    console.log(`${label}: ${error.message} — retrying`);
    await new Promise((r) => setTimeout(r, 1500 * attempt));
  }
}

async function main() {
  const saved = readJson(".cache/y2s2-saved.json");
  const subjects = Object.entries(saved.subjects || {});
  if (!subjects.length) throw new Error("no saved subjects — run _y2s2_save.mjs first");

  const env = loadEnv();
  const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
  const allQuizzes = readJson(".ollin-quizzes.json");
  const allQuestions = readJson(".ollin-questions.json");
  const localCourses = readJson(".ollin-courses.json");
  const localLinks = readJson(".ollin-saved-quizzes.json");
  const localCourseById = new Map(localCourses.map((c) => [c.id, c]));

  const { data: profiles, error: pe } = await db.from("profiles").select("id,role");
  if (pe) throw new Error(`profiles: ${pe.message}`);
  const admin = (profiles || []).find((p) => p.role === "admin");
  if (!admin) throw new Error("no admin profile");

  const { data: remotePrograms, error: proge } = await db.from("programs").select("id,code");
  if (proge) throw new Error(`programs: ${proge.message}`);
  const programIdByCode = new Map();
  for (const p of remotePrograms || []) if (p.code) programIdByCode.set(String(p.code).toUpperCase(), p.id);
  const localPrograms = readJson(".ollin-programs.json");
  const programCodeById = new Map(localPrograms.map((p) => [p.id, p.code]));

  const remoteCourses = await fetchAll(db, "courses", "id,program_id,name,year,semester,code");
  const courseKey = (programId, name, year, semester) =>
    `${programId || ""}|${normName(name)}|${year ?? ""}|${semester ?? ""}`;
  const courseIndex = new Map();
  for (const course of remoteCourses) {
    const k = courseKey(course.program_id, course.name, course.year, course.semester);
    const bucket = courseIndex.get(k) || [];
    bucket.push({ id: course.id, code: course.code || null });
    courseIndex.set(k, bucket);
  }
  const dbCourseFor = (localCourse) => {
    if (!localCourse) return null;
    const programCode = String(programCodeById.get(localCourse.program_id) || "").toUpperCase();
    const programId = programCode ? programIdByCode.get(programCode) : null;
    const candidates = (programId
      ? courseIndex.get(courseKey(programId, localCourse.name, localCourse.year, localCourse.semester)) || []
      : []
    ).slice().sort((a, b) => Number(Boolean(b.code)) - Number(Boolean(a.code)));
    return candidates[0]?.id ?? null;
  };

  for (const [subject, info] of subjects) {
    const quiz = allQuizzes.find((q) => q.id === info.quizId);
    if (!quiz) { console.log(`! missing quiz ${info.quizId}`); continue; }
    const localCourse = quiz.course_id ? localCourseById.get(quiz.course_id) : null;
    const courseId = dbCourseFor(localCourse);
    if (!courseId) { console.log(`! no db course for ${subject} (${quiz.course_id})`); continue; }
    const quizUuid = uuidFrom(quiz.id);
    const quizRow = pick({ ...quiz, id: quizUuid, host_id: admin.id, course_id: courseId }, QUIZ_COLUMNS);
    const qRows = allQuestions
      .filter((q) => q.quiz_id === quiz.id)
      .map((q) => pick({ ...q, id: uuidFrom(q.id), quiz_id: quizUuid }, QUESTION_COLUMNS));
    const linkRows = [];
    const seen = new Set();
    for (const link of localLinks.filter((l) => l.quiz_id === quiz.id)) {
      const cid = dbCourseFor(localCourseById.get(link.course_id));
      if (!cid || seen.has(cid)) continue;
      seen.add(cid);
      linkRows.push({ quiz_id: quizUuid, course_id: cid });
    }
    // Always include the quiz's own course row.
    if (!seen.has(courseId)) linkRows.push({ quiz_id: quizUuid, course_id: courseId });
    console.log(`${subject}: quiz ${quizUuid} questions ${qRows.length} links ${linkRows.length}`);
    if (DRY_RUN) continue;

    await upsert(db, "quizzes", [quizRow], { onConflict: "id" }, `quiz ${subject}`);
    for (let i = 0; i < qRows.length; i += 50) {
      await upsert(db, "questions", qRows.slice(i, i + 50), { onConflict: "id" }, `questions ${subject} ${i}`);
    }
    const { error: delErr } = await db.from("saved_quizzes").delete().eq("quiz_id", quizUuid);
    if (delErr) throw new Error(`saved_quizzes clear: ${delErr.message}`);
    await upsert(db, "saved_quizzes", linkRows, { onConflict: "quiz_id,course_id", ignoreDuplicates: true }, `links ${subject}`);
    console.log(`  stored ${subject}`);
  }

  if (DRY_RUN) { console.log("dry run — nothing written"); return; }

  // Verify by share code.
  const codes = subjects.map(([, i]) => allQuizzes.find((q) => q.id === i.quizId)?.share_code).filter(Boolean);
  const { data: stored, error: se } = await db.from("quizzes").select("id,share_code,title").in("share_code", codes);
  if (se) throw new Error(`verify: ${se.message}`);
  console.log(`verified quizzes: ${stored.length}/${codes.length}`);
  for (const s of stored) {
    const { count } = await db.from("questions").select("id", { count: "exact", head: true }).eq("quiz_id", s.id);
    console.log(`  ${s.title} → ${s.id} (${count} questions)`);
  }
}

main().catch((e) => { console.error(e.message); process.exit(1); });
