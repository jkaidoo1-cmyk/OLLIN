/** Save loose-file questions into the local store, then upload changed quizzes to Supabase. */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { randomBytes, createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const READ = (n) => JSON.parse(readFileSync(n, "utf8"));
const WRITE = (n, v) => writeFileSync(n, JSON.stringify(v, null, 2));
const now = () => new Date().toISOString();
const stemKey = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

const courses = READ(".ollin-courses.json");
const quizzes = READ(".ollin-quizzes.json");
const questions = READ(".ollin-questions.json");
const links = READ(".ollin-saved-quizzes.json");
const extracted = READ(".cache/loose-extracted.json");

const ROMAN = { i: "1", ii: "2", iii: "3", iv: "4", v: "5", vi: "6" };
const words = (text) =>
  String(text || "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").split(" ")
    .map((w) => ROMAN[w] || w).filter((w) => w && w !== "and" && w !== "the" && w !== "of").join(" ");
const VERSIONS = ["", "II", "III", "IV", "V", "VI"];
const versionLabel = (v) => VERSIONS[v] || String(v + 1);

function rowsFor(subject, level, semester) {
  const wanted = words(subject);
  const same = courses.filter((c) => words(c.name) === wanted);
  const exact = same.filter((c) => (c.year ?? null) === level && (c.semester ?? null) === semester);
  if (exact.length) return exact;
  const sameSem = same.filter((c) => (c.semester ?? null) === semester);
  if (sameSem.length) return sameSem;
  return same.filter((c) => (c.semester ?? null) === null);
}
function existingQuizzes(subject, level, semester) {
  const wanted = words(subject);
  const yearOf = (row) => (Number(row.year) >= 100 ? Math.round(Number(row.year) / 100) : Number(row.year));
  const rowIds = new Set(courses.filter((c) => words(c.name) === wanted && yearOf(c) === level && (c.semester == null || Number(c.semester) === semester)).map((c) => c.id));
  return quizzes.filter((q) => rowIds.has(q.course_id));
}
function shareCode() {
  let code;
  do code = `OLLIN-${randomBytes(3).toString("hex").toUpperCase()}`;
  while (quizzes.some((q) => q.share_code === code));
  return code;
}

const storedStems = new Set(questions.map((q) => stemKey(q.question_text || "")));
const groups = new Map();
for (const item of extracted) {
  const key = `${item.subject}|${item.level}|${item.semester}`;
  if (!groups.has(key)) groups.set(key, { subject: item.subject, level: item.level, semester: item.semester, parsed: [], sources: [], seen: new Set() });
  const g = groups.get(key);
  let kept = 0;
  for (const q of item.questions || []) {
    const k = stemKey(q.question);
    if (!k || g.seen.has(k) || storedStems.has(k)) continue;
    g.seen.add(k);
    g.parsed.push(q);
    kept++;
  }
  if (kept) g.sources.push(`${item.file} (${kept})`);
}

const changed = new Set();
for (const g of groups.values()) {
  if (!g.parsed.length) continue;
  const rows = rowsFor(g.subject, g.level, g.semester);
  if (!rows.length) { console.log("! no rows for", g.subject, g.level, g.semester); continue; }
  const existing = existingQuizzes(g.subject, g.level, g.semester);
  const newest = existing.slice().sort((a, b) => String(a.created_at || "").localeCompare(String(b.created_at || ""))).pop();
  let quiz, id, title;
  if (newest) {
    quiz = newest; id = quiz.id; title = quiz.title;
  } else {
    const version = new Set(existing.map((q) => q.title)).size;
    const base = words(g.subject).replace(/ /g, "-");
    const slug = version === 0 ? base : `${base}-${versionLabel(version).toLowerCase()}`;
    id = `pq-${rows[0].id}-${g.level}-${g.semester}-${slug}`;
    title = version === 0 ? `${g.subject} — Past Questions` : `${g.subject} — Past Questions ${versionLabel(version)}`;
    if (quizzes.some((q) => q.id === id)) { quiz = quizzes.find((q) => q.id === id); }
    else {
      const at = now();
      quiz = {
        id, host_id: "admin-001", title, description: "", share_code: shareCode(),
        time_limit_minutes: null, max_attempts: 3, show_answers_after: "after_completion",
        shuffle_questions: false, shuffle_options: false, passing_score: 50,
        starts_at: null, ends_at: null, status: "published", course_id: rows[0].id,
        material_id: null, created_at: at, updated_at: at,
      };
      quizzes.push(quiz);
    }
  }
  const mine = questions.filter((q) => q.quiz_id === id);
  const have = new Set(mine.map((q) => stemKey(q.question_text || "")));
  const fresh = g.parsed.filter((q) => !have.has(stemKey(q.question)));
  if (!fresh.length) continue;
  const at = now();
  const start = mine.reduce((m, q) => Math.max(m, (q.order_index ?? -1) + 1), 0);
  fresh.forEach((q, n) => {
    const i = start + n;
    if (!q.choices || !q.choices.length) {
      questions.push({
        id: `${id}-q${i}`, quiz_id: id, question_text: q.question,
        question_type: q.type === "theory" ? "theory" : "short_answer",
        options: null, correct_answer: q.correctAnswer, answer_key: q.correctAnswer,
        explanation: q.explanation || null, topic: null, difficulty: "medium",
        marks: q.type === "theory" ? 10 : 2, order_index: i, created_at: at, figure: null, preamble: null,
      });
      return;
    }
    const optionTexts = q.choices.map((c) => c.text);
    questions.push({
      id: `${id}-q${i}`, quiz_id: id, question_text: q.question,
      question_type: "multiple_choice", options: optionTexts,
      correct_answer: String(Math.max(0, optionTexts.indexOf(q.correctAnswer))), answer_key: q.correctAnswer,
      explanation: q.explanation || null, topic: null, difficulty: "medium", marks: 1,
      order_index: i, created_at: at, figure: null, preamble: null,
    });
  });
  const total = mine.length + fresh.length;
  quiz.description = `${total} questions read from ${g.sources.length} paper${g.sources.length === 1 ? "" : "s"} (${g.sources.join(", ")}) — ${g.level} level, semester ${g.semester}.`;
  quiz.updated_at = at;
  for (const row of rows) {
    if (!links.some((l) => l.quiz_id === id && l.course_id === row.id)) {
      links.push({ quiz_id: id, course_id: row.id, saved_at: at });
    }
  }
  for (const q of fresh) storedStems.add(stemKey(q.question));
  changed.add(id);
  console.log(`+ ${g.subject} L${g.level}S${g.semester}: +${fresh.length} (now ${total}) — ${title}`);
}
WRITE(".ollin-quizzes.json", quizzes);
WRITE(".ollin-questions.json", questions);
WRITE(".ollin-saved-quizzes.json", links);
writeFileSync(".cache/loose-changed.json", JSON.stringify([...changed], null, 1));
console.log("changed quizzes:", changed.size);

// ── Upload changed quizzes to Supabase ─────────────────────────────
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
      const r = await db.from(table).select(columns).range(from, from + 999);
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

let ok = 0;
for (const id of changed) {
  const quiz = quizzes.find((q) => q.id === id);
  if (!quiz) continue;
  const quizUuid = uuidFrom(quiz.id);
  const dbCourse = dbCourseId(localCourseById.get(quiz.course_id));
  if (!dbCourse) { console.log("! no db course for", quiz.title); continue; }
  await upsert("quizzes", [pick({ ...quiz, id: quizUuid, host_id: admin.id, course_id: dbCourse }, QUIZ_COLUMNS)], { onConflict: "id" }, `quiz ${quiz.title}`);
  const qRows = questions.filter((q) => q.quiz_id === quiz.id).map((q) => pick({ ...q, id: uuidFrom(q.id), quiz_id: quizUuid }, QUESTION_COLUMNS));
  for (let i = 0; i < qRows.length; i += 50) {
    await upsert("questions", qRows.slice(i, i + 50), { onConflict: "id" }, `questions ${quiz.title} ${i}`);
  }
  const linkRows = [];
  const seen = new Set();
  for (const l of links.filter((x) => x.quiz_id === quiz.id)) {
    const cid = dbCourseId(localCourseById.get(l.course_id));
    if (!cid || seen.has(cid)) continue;
    seen.add(cid);
    linkRows.push({ quiz_id: quizUuid, course_id: cid });
  }
  if (!seen.has(dbCourse)) linkRows.push({ quiz_id: quizUuid, course_id: dbCourse });
  const del = await db.from("saved_quizzes").delete().eq("quiz_id", quizUuid);
  if (del.error) throw new Error(`links clear ${quiz.title}: ${del.error.message}`);
  if (linkRows.length) await upsert("saved_quizzes", linkRows, { onConflict: "quiz_id,course_id", ignoreDuplicates: true }, `links ${quiz.title}`);
  ok++;
  console.log(`  uploaded ${quiz.title} — ${qRows.length} questions, ${linkRows.length} links`);
}
console.log("uploaded quizzes:", ok, "/", changed.size);
