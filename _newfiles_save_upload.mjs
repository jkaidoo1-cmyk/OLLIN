/**
 * Save the two new Technical Drawing papers as a Past Questions quiz in the
 * local store, then upload the quiz, questions and class links to Supabase.
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { randomBytes, createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const READ = (n) => JSON.parse(readFileSync(n, "utf8"));
const WRITE = (n, v) => writeFileSync(n, JSON.stringify(v, null, 2));

const SUBJECT = "Technical Drawing";
const LEVEL = 1;
const SEMESTER = 1;
const QUIZ_ID = "pq-technicaldrawing-100-1-drawing-papers";

const QUESTIONS = [
  {
    question:
      "Fig. 1 shows an isometric drawing of a casting symmetrical about the vertical plane. With full scale and using First Angle Projection, draw the following views: " +
      "I. The Front Elevation in the direction of the arrow F " +
      "II. The Plan (Top Elevation) " +
      "III. The End (Side) Elevation " +
      "Show all hidden details.",
    correctAnswer:
      "Draw the Front Elevation at full scale looking in the direction of arrow F. Show the base plate, the sloping supports, the central cylinder with its 50 mm bore and the top lugs; include the R15 and R25 rounds. " +
      "Project the Plan (Top Elevation) directly below the front view and the End (Side) Elevation to the side, using 45° projection lines as required by First Angle Projection. " +
      "Show the two Ø15 mm holes in the base, the internal bore edges and all other hidden details with dashed lines. Add centre lines and all dimensions in mm.",
    explanation:
      "Full scale; First Angle Projection with plan below and end view beside the front view; correct orientation from arrow F; hidden edges dashed; centre lines; all dimensions shown.",
    marks: 10,
    figure: {
      kind: "image",
      src: "/papers/gl127-isometric-v5.jpg",
      caption: "Fig. 1: Isometric drawing of a casting",
      labels: [],
      values: [],
    },
  },
  {
    question:
      "The figure below shows an isometric drawing of a wall bracket. Using first angle projection technique draw, in full size, the following views: " +
      "I. The Front View in the direction of arrow F " +
      "II. The Plan " +
      "III. The Left-Hand Side View. " +
      "Note: 1. The bracket is symmetrical about both the vertical and the profile planes. 2. All dimensions are in mm.",
    correctAnswer:
      "Draw the Front View first at full size in the direction of arrow F. Show the base plate (175 mm long, 50 mm wide and 15 mm thick), the two sloping supports, the central cylinder with its bore and the raised side bosses, with the R9 rounds. " +
      "Project the Plan directly below the front view and the Left-Hand Side View to the side, using 45° projection lines for First Angle Projection. " +
      "Use the symmetry about the vertical and profile planes to draw matching halves, show hidden edges with dashed lines, and add centre lines, dimensions and a title block.",
    explanation:
      "Rubric: border and title block 4 marks; front view 19; plan 17; left-hand side view 14.5; neatness 1; correct projection method 2; projection lines 2.5.",
    marks: 10,
    figure: {
      kind: "image",
      src: "/papers/td2021-bracket-v5.jpg",
      caption: "Isometric drawing of a wall bracket",
      labels: [],
      values: [],
    },
  },
];

const courses = READ(".ollin-courses.json");
const quizzes = READ(".ollin-quizzes.json");
const questions = READ(".ollin-questions.json");
const links = READ(".ollin-saved-quizzes.json");

const rows = courses.filter(
  (c) => c.name === SUBJECT && c.code && Number(c.year) === LEVEL && Number(c.semester) === SEMESTER
);
if (!rows.length) throw new Error("no matching Technical Drawing courses");
console.log("course rows:", rows.length);

let quiz = quizzes.find((q) => q.id === QUIZ_ID);
let startCount = 0;
if (!quiz) {
  let code;
  do code = `OLLIN-${randomBytes(3).toString("hex").toUpperCase()}`;
  while (quizzes.some((q) => q.share_code === code));
  const at = new Date().toISOString();
  quiz = {
    id: QUIZ_ID,
    host_id: "admin-001",
    title: "Technical Drawing — Past Questions (2018, 2021)",
    description:
      "2 drawing questions read from 2 papers (GL_127_5.pdf (1), 2021 TD Exams With Marking Scheme.pdf (1)) — 1 level, semester 1.",
    share_code: code,
    time_limit_minutes: null,
    max_attempts: 3,
    show_answers_after: "after_completion",
    shuffle_questions: false,
    shuffle_options: false,
    passing_score: 50,
    starts_at: null,
    ends_at: null,
    status: "published",
    course_id: rows[0].id,
    material_id: null,
    created_at: at,
    updated_at: at,
  };
  quizzes.push(quiz);
} else {
  startCount = questions.filter((q) => q.quiz_id === QUIZ_ID).length;
}

const existingStems = new Set(
  questions.filter((q) => q.quiz_id === QUIZ_ID).map((q) => String(q.question_text).toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim())
);
const at = quiz.updated_at || new Date().toISOString();
QUESTIONS.forEach((item, i) => {
  const key = item.question.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  if (existingStems.has(key)) return;
  questions.push({
    id: `${QUIZ_ID}-q${startCount + i}`,
    quiz_id: QUIZ_ID,
    question_text: item.question,
    question_type: "theory",
    options: null,
    correct_answer: item.correctAnswer,
    answer_key: item.correctAnswer,
    explanation: item.explanation || null,
    topic: null,
    difficulty: "medium",
    marks: item.marks || 10,
    order_index: startCount + i,
    created_at: at,
    figure: item.figure || null,
    preamble: null,
  });
});

const alreadyLinked = new Set(links.filter((l) => l.quiz_id === QUIZ_ID).map((l) => l.course_id));
for (const row of rows) {
  if (alreadyLinked.has(row.id)) continue;
  links.push({ quiz_id: QUIZ_ID, course_id: row.id, saved_at: at });
}

WRITE(".ollin-quizzes.json", quizzes);
WRITE(".ollin-questions.json", questions);
WRITE(".ollin-saved-quizzes.json", links);
console.log("saved locally:", quiz.id, "questions:", questions.filter((q) => q.quiz_id === QUIZ_ID).length, "links:", links.filter((l) => l.quiz_id === QUIZ_ID).length);

// ── Upload to Supabase ─────────────────────────────────────────────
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
  throw new Error("No .env.local or .env found");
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
    const { data, error } = await db.from(table).select(columns).range(from, from + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...(data || []));
    if (!data || data.length < 1000) return out;
  }
}

const { data: profiles, error: pe } = await db.from("profiles").select("id,role");
if (pe) throw new Error(pe.message);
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
  const code = String(programCodeById.get(localCourse.program_id) || "").toUpperCase();
  const pid = code ? programIdByCode.get(code) : null;
  const found = pid ? courseIndex.get(courseKey(pid, localCourse.name, localCourse.year, localCourse.semester)) || [] : [];
  return found[0] || null;
};
const localCourseById = new Map(courses.map((c) => [c.id, c]));

const quizUuid = uuidFrom(quiz.id);
const localCourse = localCourseById.get(quiz.course_id);
const dbCourse = dbCourseId(localCourse);
if (!dbCourse) throw new Error("no db course row for quiz course_id");
const quizRow = pick({ ...quiz, id: quizUuid, host_id: admin.id, course_id: dbCourse }, QUIZ_COLUMNS);
const qRows = questions.filter((q) => q.quiz_id === QUIZ_ID).map((q) => pick({ ...q, id: uuidFrom(q.id), quiz_id: quizUuid }, QUESTION_COLUMNS));
const linkRows = [];
const seen = new Set();
for (const link of links.filter((l) => l.quiz_id === QUIZ_ID)) {
  const cid = dbCourseId(localCourseById.get(link.course_id));
  if (!cid || seen.has(cid)) continue;
  seen.add(cid);
  linkRows.push({ quiz_id: quizUuid, course_id: cid });
}
if (!seen.has(dbCourse)) linkRows.push({ quiz_id: quizUuid, course_id: dbCourse });

console.log("uploading:", quiz.title, "uuid", quizUuid, "questions", qRows.length, "links", linkRows.length);
let r = await db.from("quizzes").upsert([quizRow], { onConflict: "id" });
if (r.error) throw new Error(`quiz upsert: ${r.error.message}`);
for (let i = 0; i < qRows.length; i += 50) {
  r = await db.from("questions").upsert(qRows.slice(i, i + 50), { onConflict: "id" });
  if (r.error) throw new Error(`questions upsert: ${r.error.message}`);
}
r = await db.from("saved_quizzes").delete().eq("quiz_id", quizUuid);
if (r.error) throw new Error(`links clear: ${r.error.message}`);
r = await db.from("saved_quizzes").upsert(linkRows, { onConflict: "quiz_id,course_id", ignoreDuplicates: true });
if (r.error) throw new Error(`links upsert: ${r.error.message}`);

const { data: stored, error: se } = await db.from("quizzes").select("id,share_code,title").eq("id", quizUuid).single();
if (se) throw new Error(`verify: ${se.message}`);
const { count } = await db.from("questions").select("id", { count: "exact", head: true }).eq("quiz_id", quizUuid);
const { count: linkCount } = await db.from("saved_quizzes").select("course_id", { count: "exact", head: true }).eq("quiz_id", quizUuid);
console.log(`verified live: ${stored.title} → ${stored.id} share ${stored.share_code} | questions ${count} | links ${linkCount}`);
