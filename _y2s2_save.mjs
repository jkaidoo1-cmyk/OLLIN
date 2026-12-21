/**
 * Save the staged Y2S2 questions into the local store as one new
 * "— Past Questions" quiz per subject (same shape as import-local.mjs).
 * If a subject already has a saved quiz, append the new questions to it.
 * Writes .cache/y2s2-saved.json with what was created.
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { randomBytes } from "node:crypto";

const READ = (n) => JSON.parse(readFileSync(n, "utf8"));
const WRITE = (n, v) => writeFileSync(n, JSON.stringify(v, null, 2));

const stage = READ(".cache/y2s2-extracted.json");
const courses = READ(".ollin-courses.json");
const quizzes = READ(".ollin-quizzes.json");
const questions = READ(".ollin-questions.json");
const links = READ(".ollin-saved-quizzes.json");

const ROMAN = { i: "1", ii: "2", iii: "3", iv: "4", v: "5", vi: "6" };
function words(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .map((w) => ROMAN[w] || w)
    .filter((w) => w && w !== "and" && w !== "the" && w !== "of")
    .join(" ");
}
const LEVEL = 2, SEMESTER = 2;

function rowsFor(subject) {
  const wanted = words(subject);
  const same = courses.filter((c) => words(c.name) === wanted);
  const exact = same.filter((c) => (c.year ?? null) === LEVEL && (c.semester ?? null) === SEMESTER);
  return exact.length ? exact : same.filter((c) => (c.semester ?? null) === SEMESTER);
}

function existingQuizzes(subject) {
  const wanted = words(subject);
  const yearOf = (row) => (Number(row.year) >= 100 ? Math.round(Number(row.year) / 100) : Number(row.year));
  const rowIds = new Set(
    courses
      .filter((c) => words(c.name) === wanted && yearOf(c) === LEVEL && (c.semester == null || Number(c.semester) === SEMESTER))
      .map((c) => c.id)
  );
  return quizzes.filter((q) => rowIds.has(q.course_id));
}

const VERSIONS = ["", "II", "III", "IV", "V", "VI"];
const versionLabel = (v) => VERSIONS[v] || String(v + 1);
const now = () => new Date().toISOString();
const stemKey = (s) => String(s).toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

function shareCode() {
  let code;
  do code = `OLLIN-${randomBytes(3).toString("hex").toUpperCase()}`;
  while (quizzes.some((q) => q.share_code === code));
  return code;
}

function questionRow(id, quizId, q, orderIndex, at) {
  if (!q.choices || !q.choices.length) {
    const type = q.type === "theory" ? "theory" : "short_answer";
    return {
      id,
      quiz_id: quizId,
      question_text: q.question,
      question_type: type,
      options: null,
      correct_answer: q.correctAnswer,
      answer_key: q.correctAnswer,
      explanation: q.explanation || null,
      topic: null,
      difficulty: "medium",
      marks: type === "theory" ? 10 : 2,
      order_index: orderIndex,
      created_at: at,
      figure: q.figure || null,
      preamble: null,
    };
  }
  const optionTexts = q.choices.map((c) => c.text);
  return {
    id,
    quiz_id: quizId,
    question_text: q.question,
    question_type: "multiple_choice",
    options: optionTexts,
    correct_answer: String(Math.max(0, optionTexts.indexOf(q.correctAnswer))),
    answer_key: q.correctAnswer,
    explanation: q.explanation || null,
    topic: null,
    difficulty: "medium",
    marks: 1,
    order_index: orderIndex,
    created_at: at,
    figure: q.figure || null,
    preamble: q.preamble || null,
  };
}

const saved = existsSync(".cache/y2s2-saved.json") ? READ(".cache/y2s2-saved.json") : { subjects: {} };
const storedStems = new Set(questions.map((q) => stemKey(q.question_text || "")));

for (const [subject, bucket] of Object.entries(stage.courses)) {
  const raw = (bucket.questions || []).filter((q) => q && q.question && q.question.length >= 12 && !q.hold);
  if (!raw.length) continue;

  // Dedupe against the current store (covers a prior partial run).
  const fresh = [];
  const seen = new Set(storedStems);
  for (const q of raw) {
    const k = stemKey(q.question || "");
    if (!k || seen.has(k)) continue;
    seen.add(k);
    fresh.push(q);
  }

  const prior = saved.subjects[subject];
  if (prior) {
    const quiz = quizzes.find((z) => z.id === prior.quizId);
    if (!quiz) {
      console.log(`! saved quiz missing for ${subject}: ${prior.quizId}`);
      continue;
    }
    if (!fresh.length) {
      console.log(`skip ${subject}: no new questions`);
      continue;
    }
    const at = now();
    const mine = questions.filter((q) => q.quiz_id === prior.quizId);
    const start = mine.reduce((m, q) => Math.max(m, (q.order_index ?? -1) + 1), 0);
    fresh.forEach((q, i) => {
      questions.push(questionRow(`${prior.quizId}-q${start + i}`, prior.quizId, q, start + i, at));
      storedStems.add(stemKey(q.question || ""));
    });
    const total = mine.length + fresh.length;
    const sources = (bucket.sources || []).map((s) => `${s.file} (${s.count})`);
    quiz.description =
      `${total} questions read from ${bucket.sources.length} paper${bucket.sources.length === 1 ? "" : "s"} ` +
      `(${sources.join(", ")}) — ${LEVEL} level, semester ${SEMESTER}.`;
    quiz.updated_at = at;
    const rows = rowsFor(subject);
    for (const row of rows) {
      if (links.some((l) => l.quiz_id === prior.quizId && l.course_id === row.id)) continue;
      links.push({ quiz_id: prior.quizId, course_id: row.id, saved_at: at });
    }
    prior.questions = total;
    console.log(`+ ${subject}: appended ${fresh.length} questions to ${prior.title} (now ${total})`);
    WRITE(".ollin-quizzes.json", quizzes);
    WRITE(".ollin-questions.json", questions);
    WRITE(".ollin-saved-quizzes.json", links);
    WRITE(".cache/y2s2-saved.json", saved);
    continue;
  }
  if (!fresh.length) {
    console.log(`skip ${subject}: all questions already stored`);
    continue;
  }

  const rows = rowsFor(subject);
  if (!rows.length) {
    console.log(`! no course rows for ${subject}`);
    continue;
  }

  const existing = existingQuizzes(subject);
  const version = new Set(existing.map((q) => q.title)).size;
  const base = words(subject).replace(/ /g, "-");
  const slug = version === 0 ? base : `${base}-${versionLabel(version).toLowerCase()}`;
  const id = `pq-${rows[0].id}-${LEVEL}-${SEMESTER}-${slug}`;
  const title = version === 0 ? `${subject} — Past Questions` : `${subject} — Past Questions ${versionLabel(version)}`;
  if (quizzes.some((q) => q.id === id)) {
    console.log(`! quiz id already exists: ${id}`);
    continue;
  }
  const at = now();
  const sources = (bucket.sources || []).map((s) => `${s.file} (${s.count})`);
  const description =
    `${fresh.length} questions read from ${bucket.sources.length} paper${bucket.sources.length === 1 ? "" : "s"} ` +
    `(${sources.join(", ")}) — ${LEVEL} level, semester ${SEMESTER}.`;

  quizzes.push({
    id,
    host_id: "admin-001",
    title,
    description,
    share_code: shareCode(),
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
  });

  fresh.forEach((q, i) => {
    questions.push(questionRow(`${id}-q${i}`, id, q, i, at));
    storedStems.add(stemKey(q.question || ""));
  });

  for (const row of rows) {
    if (links.some((l) => l.quiz_id === id && l.course_id === row.id)) continue;
    links.push({ quiz_id: id, course_id: row.id, saved_at: at });
  }

  saved.subjects[subject] = { quizId: id, title, questions: fresh.length, rows: rows.length, level: LEVEL, semester: SEMESTER, createdAt: at };
  console.log(`+ ${subject}: ${fresh.length} questions, ${rows.length} rows — ${title}`);
  WRITE(".ollin-quizzes.json", quizzes);
  WRITE(".ollin-questions.json", questions);
  WRITE(".ollin-saved-quizzes.json", links);
  WRITE(".cache/y2s2-saved.json", saved);
}

WRITE(".ollin-quizzes.json", quizzes);
WRITE(".ollin-questions.json", questions);
WRITE(".ollin-saved-quizzes.json", links);
WRITE(".cache/y2s2-saved.json", saved);
console.log("saved subjects:", Object.keys(saved.subjects).length);
