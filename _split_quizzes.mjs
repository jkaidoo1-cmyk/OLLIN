/**
 * Split quizzes with 40+ questions into smaller parts, using the agreed rule:
 * 40-50 -> 2, 51-80 -> 3, 81-100 -> 4, 101-130 -> 5, 131-150 -> 6,
 * more than 150 -> about 25 questions per part.
 * Questions that share a preamble or figure stay in the same part.
 * Updates the local store and Supabase (deletes the old quiz row, adds parts).
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { randomBytes, createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const DRY = process.argv.includes("--dry-run");
const READ = (n) => JSON.parse(readFileSync(n, "utf8"));
const WRITE = (n, v) => writeFileSync(n, JSON.stringify(v, null, 2));
const now = () => new Date().toISOString();

const courses = READ(".ollin-courses.json");
const quizzes = READ(".ollin-quizzes.json");
const questions = READ(".ollin-questions.json");
const links = READ(".ollin-saved-quizzes.json");

function partCount(n) {
  if (n < 40) return 1;
  if (n <= 50) return 2;
  if (n <= 80) return 3;
  if (n <= 100) return 4;
  if (n <= 130) return 5;
  if (n <= 150) return 6;
  return Math.ceil(n / 25);
}

const byQuiz = new Map();
for (const q of questions) {
  if (!byQuiz.has(q.quiz_id)) byQuiz.set(q.quiz_id, []);
  byQuiz.get(q.quiz_id).push(q);
}

const toSplit = quizzes.filter((q) => String(q.id).startsWith("pq-") && (byQuiz.get(q.id)?.length || 0) >= 40);
console.log("quizzes to split:", toSplit.length, DRY ? "(dry run)" : "");
for (const q of toSplit) console.log(" ", byQuiz.get(q.id).length, "|", q.title);

const shareTaken = new Set(quizzes.map((q) => q.share_code));
function newShareCode() {
  let code;
  do code = `OLLIN-${randomBytes(3).toString("hex").toUpperCase()}`;
  while (shareTaken.has(code));
  shareTaken.add(code);
  return code;
}

function buildBlocks(list) {
  const blocks = [];
  for (const q of list) {
    const last = blocks[blocks.length - 1];
    const sharePreamble = last && last[0].preamble && q.preamble && last[0].preamble === q.preamble;
    const shareFigure = last && last[0].figure && q.figure && last[0].figure.src && last[0].figure.src === q.figure.src;
    if (sharePreamble || shareFigure) last.push(q);
    else blocks.push([q]);
  }
  return blocks;
}

function partition(blocks, k) {
  const total = blocks.reduce((s, b) => s + b.length, 0);
  if (k <= 1) return [blocks.flat()];
  const parts = [];
  let cur = [];
  let placedBefore = 0;
  let partIndex = 0;
  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    const blocksLeft = blocks.length - i;
    const targetEnd = Math.round((total * (partIndex + 1)) / k);
    if (
      partIndex < k - 1 &&
      cur.length > 0 &&
      placedBefore + cur.length >= targetEnd &&
      blocksLeft >= k - partIndex - 1
    ) {
      parts.push(cur);
      placedBefore += cur.length;
      cur = [];
      partIndex++;
    }
    cur.push(...block);
  }
  if (cur.length) parts.push(cur);
  return parts;
}

const plan = [];
const newQuizzes = [];
const newQuestions = [];
const newLinks = [];
const removeQuizIds = new Set();
const removeQuestionIds = new Set();
const removeLinkKeys = new Set();

for (const quiz of toSplit) {
  const list = byQuiz.get(quiz.id).slice().sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0));
  let k = partCount(list.length);
  const blocks = buildBlocks(list);
  k = Math.min(k, blocks.length);
  const parts = partition(blocks, k);
  console.log(`\n${quiz.title}: ${list.length} q -> ${k} parts [${parts.map((p) => p.length).join(", ")}]`);
  if (parts.length !== k) throw new Error(`partition produced ${parts.length} parts, wanted ${k} for ${quiz.id}`);
  const quizLinks = links.filter((l) => l.quiz_id === quiz.id);
  removeQuizIds.add(quiz.id);
  for (const q of list) removeQuestionIds.add(q.id);
  for (const l of quizLinks) removeLinkKeys.add(`${l.quiz_id}|${l.course_id}`);

  const at = now();
  parts.forEach((partQuestions, idx) => {
    const partId = `${quiz.id}-part${idx + 1}`;
    const title = `${quiz.title} · Part ${idx + 1} of ${k}`;
    const newQuiz = {
      ...quiz,
      id: partId,
      title,
      description: `${quiz.description || ""} Part ${idx + 1} of ${k}.`.trim(),
      share_code: newShareCode(),
      created_at: at,
      updated_at: at,
    };
    newQuizzes.push(newQuiz);
    partQuestions.forEach((q, j) => {
      newQuestions.push({
        ...q,
        id: `${partId}-q${j}`,
        quiz_id: partId,
        order_index: j,
        created_at: q.created_at || at,
      });
    });
    for (const l of quizLinks) {
      newLinks.push({ quiz_id: partId, course_id: l.course_id, saved_at: at });
    }
    plan.push({ oldId: quiz.id, partId, title, questions: partQuestions.length });
  });
}

if (DRY) {
  console.log("\ndry run: no writes");
  process.exit(0);
}

// Backup before changing the local store.
if (existsSync(".cache/split-backup.json") === false) {
  writeFileSync(".cache/split-backup.json", JSON.stringify({ quizzes, questions, links }, null, 1));
}

const keptQuizzes = quizzes.filter((q) => !removeQuizIds.has(q.id));
const keptQuestions = questions.filter((q) => !removeQuestionIds.has(q.id));
const keptLinks = links.filter((l) => !removeLinkKeys.has(`${l.quiz_id}|${l.course_id}`));
WRITE(".ollin-quizzes.json", [...keptQuizzes, ...newQuizzes]);
WRITE(".ollin-questions.json", [...keptQuestions, ...newQuestions]);
WRITE(".ollin-saved-quizzes.json", [...keptLinks, ...newLinks]);
console.log(`\nlocal store updated: removed ${removeQuizIds.size} quizzes, added ${newQuizzes.length} parts, ${newQuestions.length} questions`);

// Keep the Y2S2 helper map pointing at the first part of each split quiz.
if (existsSync(".cache/y2s2-saved.json")) {
  const saved = READ(".cache/y2s2-saved.json");
  let changed = false;
  for (const info of Object.values(saved.subjects || {})) {
    const p = plan.find((x) => x.oldId === info.quizId);
    if (p) { info.quizId = p.partId; changed = true; }
  }
  if (changed) WRITE(".cache/y2s2-saved.json", saved);
}

// ── Push to Supabase ──────────────────────────────────────────────
function loadEnv() {
  for (const name of [".env.local", ".env"]) {
    if (!existsSync(name)) continue;
    const env = {};
    for (const line of readFileSync(name, "utf-8").split(/\r?\n/)) {
      const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (m) env[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
    }
    return env;
  }
  throw new Error("No .env.local found");
}
const env = loadEnv();
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
function uuidFrom(seed) {
  const hex = createHash("sha1").update(`ollin-past-questions:${seed}`).digest("hex").slice(0, 32);
  const v = hex.slice(0, 12) + "4" + hex.slice(13, 16) + "8" + hex.slice(17, 32);
  return `${v.slice(0, 8)}-${v.slice(8, 12)}-${v.slice(12, 16)}-${v.slice(16, 20)}-${v.slice(20, 32)}`;
}
const QUIZ_COLUMNS = ["id", "host_id", "title", "description", "share_code", "time_limit_minutes", "max_attempts", "show_answers_after", "shuffle_questions", "shuffle_options", "passing_score", "starts_at", "ends_at", "status", "course_id", "material_id", "created_at", "updated_at"];
const QUESTION_COLUMNS = ["id", "quiz_id", "question_text", "question_type", "options", "correct_answer", "explanation", "topic", "difficulty", "marks", "order_index", "created_at", "figure", "preamble"];
const pick = (row, cols) => Object.fromEntries(cols.filter((c) => row[c] !== undefined).map((c) => [c, row[c]]));
const normName = (name) => String(name || "").toLowerCase().replace(/[^a-z0-9]+/g, "");

async function fetchAll(table, columns) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    let data = null;
    for (let attempt = 1; attempt <= 8; attempt++) {
      const r = await db.from(table).select(columns).order("id").range(from, from + 999);
      if (!r.error) { data = r.data; break; }
      if (attempt === 8) throw new Error(`${table}: ${r.error.message}`);
      await new Promise((res) => setTimeout(res, 1000 * attempt));
    }
    out.push(...(data || []));
    if (!data || data.length < 1000) return out;
  }
}
async function upsert(table, rows, options, label) {
  for (let attempt = 1; attempt <= 6; attempt++) {
    const { error } = await db.from(table).upsert(rows, options);
    if (!error) return;
    if (attempt === 6) throw new Error(`${label}: ${error.message}`);
    console.log(`${label}: ${error.message} — retrying`);
    await new Promise((res) => setTimeout(res, 1500 * attempt));
  }
}

const { data: profiles } = await db.from("profiles").select("id,role");
const admin = (profiles || []).find((p) => p.role === "admin");
if (!admin) throw new Error("no admin profile");
const remotePrograms = await fetchAll("programs", "id,code");
const programIdByCode = new Map();
for (const p of remotePrograms) if (p.code) programIdByCode.set(String(p.code).toUpperCase(), p.id);
const localPrograms = READ(".ollin-programs.json");
const programCodeById = new Map(localPrograms.map((p) => [p.id, p.code]));
const remoteCourses = await fetchAll("courses", "id,program_id,name,year,semester,code");
const courseKey = (programId, name, year, semester) => `${programId || ""}|${normName(name)}|${year ?? ""}|${semester ?? ""}`;
const courseIndex = new Map();
for (const c of remoteCourses) {
  const k = courseKey(c.program_id, c.name, c.year, c.semester);
  if (!courseIndex.has(k)) courseIndex.set(k, []);
  courseIndex.get(k).push(c.id);
}
const dbCourseId = (localCourse) => {
  if (!localCourse) return null;
  const code = String(programCodeById.get(localCourse.program_id) || "").toUpperCase();
  const pid = code ? programIdByCode.get(code) : null;
  const found = pid ? courseIndex.get(courseKey(pid, localCourse.name, localCourse.year, localCourse.semester)) || [] : [];
  return found[0] || null;
};
const localCourseById = new Map(courses.map((c) => [c.id, c]));

// Delete old quiz rows (cascades old questions and links).
for (const oldId of removeQuizIds) {
  const oldUuid = uuidFrom(oldId);
  for (let attempt = 1; attempt <= 6; attempt++) {
    const { error } = await db.from("quizzes").delete().eq("id", oldUuid);
    if (!error) break;
    if (attempt === 6) throw new Error(`delete ${oldId}: ${error.message}`);
    await new Promise((res) => setTimeout(res, 1500 * attempt));
  }
}
console.log("deleted old quizzes in Supabase:", removeQuizIds.size);

// Insert parts.
const partLinks = new Map();
for (const l of newLinks) {
  if (!partLinks.has(l.quiz_id)) partLinks.set(l.quiz_id, []);
  partLinks.get(l.quiz_id).push(l);
}
const quizRows = [];
const questionRows = [];
const linkRows = [];
for (const quiz of newQuizzes) {
  const quizUuid = uuidFrom(quiz.id);
  const dbCourse = dbCourseId(localCourseById.get(quiz.course_id));
  if (!dbCourse) throw new Error(`no db course for ${quiz.title}`);
  quizRows.push(pick({ ...quiz, id: quizUuid, host_id: admin.id, course_id: dbCourse }, QUIZ_COLUMNS));
  for (const q of newQuestions.filter((x) => x.quiz_id === quiz.id)) {
    questionRows.push(pick({ ...q, id: uuidFrom(q.id), quiz_id: quizUuid }, QUESTION_COLUMNS));
  }
  const seen = new Set();
  for (const l of partLinks.get(quiz.id) || []) {
    const cid = dbCourseId(localCourseById.get(l.course_id));
    if (!cid || seen.has(cid)) continue;
    seen.add(cid);
    linkRows.push({ quiz_id: quizUuid, course_id: cid });
  }
  if (!seen.has(dbCourse)) linkRows.push({ quiz_id: quizUuid, course_id: dbCourse });
}
for (let i = 0; i < quizRows.length; i += 100) await upsert("quizzes", quizRows.slice(i, i + 100), { onConflict: "id" }, `quizzes ${i}`);
for (let i = 0; i < questionRows.length; i += 50) await upsert("questions", questionRows.slice(i, i + 50), { onConflict: "id" }, `questions ${i}`);
for (let i = 0; i < linkRows.length; i += 100) await upsert("saved_quizzes", linkRows.slice(i, i + 100), { onConflict: "quiz_id,course_id", ignoreDuplicates: true }, `links ${i}`);

// Verify counts.
let ok = 0;
for (const quiz of newQuizzes) {
  const quizUuid = uuidFrom(quiz.id);
  const { count } = await db.from("questions").select("id", { count: "exact", head: true }).eq("quiz_id", quizUuid);
  const { count: linkCount } = await db.from("saved_quizzes").select("course_id", { count: "exact", head: true }).eq("quiz_id", quizUuid);
  console.log(`  ${quiz.title} — ${count} q, ${linkCount} links`);
  if (count > 0) ok++;
}
console.log(`verified parts with questions: ${ok}/${newQuizzes.length}`);
