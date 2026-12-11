#!/usr/bin/env node
/**
 * Past-question pipeline: archive → local store, without a server or an AI key.
 *
 * The earlier importer posts each paper to the app's AI extractor. That needs a
 * running server and a paid key, and it is why papers the extractor never saw
 * stayed out of the site. This script reads the same archive zips, parses the
 * papers whose answers are printed on them, and writes the result straight into
 * the file store (.ollin-quizzes.json / .ollin-questions.json /
 * .ollin-saved-quizzes.json). `sync-supabase.mjs` then pushes it to the database
 * the deployed site reads.
 *
 * Folder → subject uses the mapping the AI run already settled (the `courses`
 * array of .ollin-past-questions.json: archive folder → catalogue course name),
 * so a paper is filed under the course it was matched to, not a fresh guess.
 *
 * A quiz is saved once and linked to every class row that teaches the subject —
 * the same one-quiz-many-classes shape the saved-quizzes route writes — so the
 * student list shows it under their own course code.
 *
 * Usage:
 *   node scripts/past-questions/import-local.mjs --dry-run
 *   node scripts/past-questions/import-local.mjs --apply
 *
 * Flags: --apply, --dry-run, --level 100, --courses "CALCULUS", --max 200
 *        (questions kept per quiz), --papers 40 (papers read per course).
 */

import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, extname, join, resolve } from "node:path";
import { randomBytes } from "node:crypto";
import {
  describeEntry,
  extractCandidates,
  extractText,
  isCandidate,
  listEntries,
} from "./extract.mjs";
import { parseMcqs, parseStems, stemKey } from "./parse.mjs";
import { answerOpenQuestions, answerQuestions } from "./ai.mjs";

const ROOT = process.cwd();
const ARCHIVE_DIR = join(ROOT, "..", "files"); // the archive zips sit beside the app, in files/
const WORK_DIR = join(ROOT, ".cache", "import-local");
const APPLY = process.argv.includes("--apply");
const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : null;
};
const LEVEL = flag("--level") ? Number(flag("--level")) : null;
const COURSE_FILTER = (flag("--courses") || "")
  .split(",")
  .map((s) => s.trim().toUpperCase())
  .filter(Boolean);
const MAX_QUESTIONS = Number(flag("--max") || 2000);
const MAX_PAPERS = Number(flag("--papers") || 40);
// Solve papers that print no answer key with the app's AI providers.
const AI = process.argv.includes("--ai");
// Read scanned papers (page pictures, no text layer) with the AI vision pass.
const OCR = process.env.OLLIN_OCR === "1";
// Read the loose papers from this folder instead of the archive root.
const LOOSE_DIR = flag("--folder") ? resolve(ROOT, flag("--folder")) : ARCHIVE_DIR;
// Skip the archive zips (a loose-folder run does not need them again).
const NO_ZIPS = process.argv.includes("--no-zips");
// Read the loose folder's subfolders too (the papers already moved aside).
const RECURSIVE = process.argv.includes("--recursive");
const TEXT_EXT = new Set([".pdf", ".docx", ".doc", ".txt"]);

/** Every readable paper under a folder, subfolders included when asked. */
function looseFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (RECURSIVE) out.push(...looseFiles(full));
      continue;
    }
    if (TEXT_EXT.has(extname(entry.name).toLowerCase())) out.push(full);
  }
  return out;
}

const read = (name) => JSON.parse(readFileSync(join(ROOT, name), "utf-8"));
const write = (name, value) => writeFileSync(join(ROOT, name), JSON.stringify(value, null, 2));

const courses = read(".ollin-courses.json");
const quizzes = read(".ollin-quizzes.json");
const questions = read(".ollin-questions.json");
const links = read(".ollin-saved-quizzes.json");
const report = read(".ollin-past-questions.json");

// ─── Matching ────────────────────────────────────────────────────────

const ROMAN = { i: "1", ii: "2", iii: "3", iv: "4", v: "5", vi: "6" };

/** Case, score markers, punctuation and roman numerals do not distinguish courses. */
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

/** The subject name the AI run settled for this archive folder, if any. */
function subjectFor(folder, level, semester) {
  const hit = (report.courses || []).find(
    (c) =>
      c.course === folder &&
      Number(c.level) === level &&
      (c.semester == null || Number(c.semester) === semester)
  );
  return hit?.subject || null;
}

/**
 * Every class row that teaches this subject in this term. A row without a code
 * is still an offering: the catalogue publishes no code for most second
 * semester courses, and skipping those rows is what left their quizzes out.
 */
function rowsFor(subject, level, semester) {
  const wanted = words(subject);
  const same = courses.filter((c) => words(c.name) === wanted);
  const exactTerm = same.filter(
    (c) => (c.year ?? null) === level && (c.semester ?? null) === semester
  );
  if (exactTerm.length) return exactTerm;
  // The catalogue sometimes files a course in a neighbouring year; keep the
  // term the paper says and only accept rows of the same name.
  const sameSemester = same.filter((c) => (c.semester ?? null) === semester);
  if (sameSemester.length) return sameSemester;
  const unplaced = same.filter((c) => (c.semester ?? null) === null);
  if (unplaced.length) return unplaced;

  // The archive files a paper under the level it was sat, which can differ from
  // the year the catalogue records ("Research Methods and Ethics in Science"
  // is listed at year 3). Fall back to the term most of the rows share, never
  // mixing two terms into one quiz.
  const byTerm = new Map();
  for (const c of same) {
    const key = `${c.year ?? "?"}/${c.semester ?? "?"}`;
    if (!byTerm.has(key)) byTerm.set(key, []);
    byTerm.get(key).push(c);
  }
  const biggest = [...byTerm.values()].sort((a, b) => b.length - a.length)[0] || [];
  return biggest;
}

/**
 * The quizzes a subject already has at this level and semester. This reads the
 * quiz's own course row, not its id: older imports wrote the year as 100/200/300
 * and newer ones as 1/2/3, so matching on the id counted a subject as new and
 * gave two quizzes the same title.
 */
function existingQuizzes(subject, level, semester) {
  const wanted = words(subject);
  const yearOf = (row) => (Number(row.year) >= 100 ? Math.round(Number(row.year) / 100) : Number(row.year));
  const rowIds = new Set(
    courses
      .filter(
        (c) =>
          words(c.name) === wanted &&
          yearOf(c) === level &&
          (c.semester == null || Number(c.semester) === semester)
      )
      .map((c) => c.id)
  );
  return quizzes.filter((q) => rowIds.has(q.course_id));
}

const VERSIONS = ["", "II", "III", "IV", "V", "VI"];
const versionLabel = (version) => VERSIONS[version] || String(version + 1);

// ─── Store writes ────────────────────────────────────────────────────

const now = () => new Date().toISOString();

function shareCode() {
  let code;
  do {
    code = `OLLIN-${randomBytes(3).toString("hex").toUpperCase()}`;
  } while (quizzes.some((q) => q.share_code === code));
  return code;
}

const storedStems = new Set(questions.map((q) => stemKey(q.question_text || "")));

/**
 * Questions of one paper. A normal PDF/DOCX is parsed from its text layer. A
 * scanned paper has none, so its page pictures are sent to the AI key that the
 * site itself uses for an uploaded image: one call per page returns the
 * questions together with their answers.
 */
async function questionsFromFile(file, subject, knownText) {
  const text = knownText ?? (await extractText(file).catch(() => ({ text: "" }))).text;
  const bare = String(text || "").replace(/\s/g, "");
  if (OCR && AI && /\.pdf$/i.test(file) && bare.length < 60) {
    try {
      const { extractExamPages } = await import("./ocr.mjs");
      const read = await extractExamPages(readFileSync(file), { filePath: file, subject });
      if (read.questions.length) return read.questions;
    } catch (err) {
      console.log(`  ! scan ${file.split(/[\\/]/).pop()}: ${err.message.slice(0, 90)}`);
    }
  }
  if (!text) return [];
  const found = parseMcqs(text, { maxQuestions: 5000, allowMissingAnswer: AI }).questions;
  // A written paper prints no options, so the MCQ parser finds nothing.
  if (!found.length && AI) return parseStems(text).questions;
  return found;
}

/**
 * A parsed block that is really an exam question. A paper without an answer
 * key parses into every numbered run in the file, including lecture headings
 * and section titles; those must not become quiz items or AI prompts.
 */
function isQuestionBlock(q) {
  if (q.correctAnswer) return true;
  if (!Array.isArray(q.choices) || q.choices.length < 3) return false;
  if (q.question.length < 15) return false;
  return (
    /\?/.test(q.question) ||
    /\b(which|what|why|how|who|whose|when|where|select|choose|identify|calculate|compute|state|define|name|list|mention|give|true or false|fill in)\b/i.test(
      q.question
    )
  );
}

/**
 * Show the questions an AI pass could solve. With --ai and --apply, ask the
 * providers for the correct option of each; drop what nothing can settle,
 * because the app cannot grade an unanswered question.
 */
async function resolvePending(parsed, subject, label, fileName) {
  const answered = parsed.filter((q) => q.correctAnswer);
  // A written paper has stems only: the site grades those against a model
  // answer, so they are solved by the second pass, not dropped.
  const open = parsed.filter((q) => !q.correctAnswer && !(q.choices && q.choices.length));
  const pending = parsed.filter(
    (q) => !q.correctAnswer && q.choices && q.choices.length && isQuestionBlock(q)
  );
  const needSolve = pending.length + open.length;
  if (!needSolve) return { questions: answered, pending: 0, solved: 0 };

  if (!AI || !APPLY) {
    return { questions: [...answered, ...pending, ...open], pending: needSolve, solved: 0 };
  }

  const solved = [];
  if (pending.length) {
    const answers = await answerQuestions(
      pending.map((q) => ({ question: q.question, options: q.choices.map((c) => c.text) })),
      { subject, label, fileName }
    );
    pending.forEach((q, i) => {
      const answer = answers.get(i);
      if (!answer) return;
      q.correctAnswer = q.choices[answer.index].text;
      q.answerLabel = q.choices[answer.index].label;
      q.explanation = answer.why || null;
      solved.push(q);
    });
  }

  if (open.length) {
    const answers = await answerOpenQuestions(
      open.map((q) => ({ question: q.question })),
      { subject, label, fileName }
    );
    open.forEach((q, i) => {
      const answer = answers.get(i);
      if (!answer) return;
      q.correctAnswer = answer.answer;
      q.type = answer.type;
      q.explanation = answer.rubric || null;
      q.answerLabel = null;
      solved.push(q);
    });
  }

  return { questions: [...answered, ...solved], pending: needSolve, solved: solved.length };
}

function saveQuiz({ subject, level, semester, rows, parsed, sources, aiCount = 0, appendToNewest = false }) {
  // One subject already has one quiz per class row, so its copies share a
  // title: the number of distinct titles is how many versions exist, not the
  // number of rows carrying them.
  const existing = existingQuizzes(subject, level, semester);
  const version = new Set(existing.map((q) => q.title)).size;
  const base = words(subject).replace(/ /g, "-");
  const slug = version === 0 ? base : `${base}-${versionLabel(version).toLowerCase()}`;
  // A loose folder is read again as more of its papers appear. Appending to the
  // newest copy keeps the subject at one growing quiz instead of adding a new
  // "Past Questions III" each run; the questions already there are skipped by
  // the caller, so only the new ones are written.
  const newest = appendToNewest && existing.length
    ? existing
        .slice()
        .sort((a, b) => String(a.created_at || "").localeCompare(String(b.created_at || "")))
        .pop()
    : null;
  const id = newest ? newest.id : `pq-${rows[0].id}-${level}-${semester}-${slug}`;
  const title =
    version === 0
      ? `${subject} — Past Questions`
      : `${subject} — Past Questions ${versionLabel(version)}`;
  const at = now();

  const describe = (count) =>
    `${count} question${count === 1 ? "" : "s"} read from ` +
    `${sources.length} paper${sources.length === 1 ? "" : "s"} (${sources.join(", ")}) ` +
    `— ${level} level, semester ${semester}.` +
    (aiCount
      ? ` ${aiCount} answer${aiCount === 1 ? "" : "s"} solved with AI where the paper printed none.`
      : "");

  const linkRows = () => {
    for (const row of rows) {
      if (links.some((l) => l.quiz_id === id && l.course_id === row.id)) continue;
      links.push({ quiz_id: id, course_id: row.id, saved_at: at });
    }
  };

  // A second run over the same papers must grow the quiz it already made, not
  // make a newer version of it: the id is derived from the subject and term, so
  // an existing quiz with that id is the same quiz.
  const already = quizzes.find((q) => q.id === id);
  if (already) {
    const mine = questions.filter((q) => q.quiz_id === id);
    const have = new Set(mine.map((q) => stemKey(q.question_text || "")));
    const fresh = parsed.filter((q) => !have.has(stemKey(q.question)));
    if (!fresh.length) {
      linkRows();
      return { id, title: already.title, rows: rows.length, added: 0 };
    }
    writeQuestions(id, fresh, at, mine.length);
    already.description = describe(mine.length + fresh.length);
    already.updated_at = at;
    linkRows();
    return { id, title: already.title, rows: rows.length, added: fresh.length };
  }

  if (newest) {
    // The copy is the quiz; only its questions grow.
    const mine = questions.filter((q) => q.quiz_id === id);
    const have = new Set(mine.map((q) => stemKey(q.question_text || "")));
    const fresh = parsed.filter((q) => !have.has(stemKey(q.question)));
    if (!fresh.length) {
      linkRows();
      return { id, title: newest.title, rows: rows.length, added: 0 };
    }
    writeQuestions(id, fresh, at, mine.length);
    newest.description = describe(mine.length + fresh.length);
    newest.updated_at = at;
    linkRows();
    return { id, title: newest.title, rows: rows.length, added: fresh.length };
  }

  quizzes.push({
    id,
    host_id: "admin-001",
    title,
    description: describe(parsed.length),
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

  writeQuestions(id, parsed, at, 0);
  linkRows();

  return { id, title, rows: rows.length, added: parsed.length };
}

/** Store the questions of one quiz, numbering them from `start`. */
function writeQuestions(id, list, at, start) {
  list.forEach((q, n) => {
    const i = start + n;
    // A written-paper question carries its model answer, not an option index.
    if (!q.choices || !q.choices.length) {
      questions.push({
        id: `${id}-q${i}`,
        quiz_id: id,
        question_text: q.question,
        question_type: q.type === "theory" ? "theory" : "short_answer",
        options: null,
        correct_answer: q.correctAnswer,
        answer_key: q.correctAnswer,
        explanation: q.explanation || null,
        topic: null,
        difficulty: "medium",
        marks: q.type === "theory" ? 10 : 2,
        order_index: i,
        created_at: at,
        figure: null,
        preamble: null,
      });
      return;
    }

    const optionTexts = q.choices.map((c) => c.text);
    questions.push({
      id: `${id}-q${i}`,
      quiz_id: id,
      question_text: q.question,
      question_type: "multiple_choice",
      options: optionTexts,
      // The app stores the option's position, with the text kept for review.
      correct_answer: String(optionTexts.indexOf(q.correctAnswer)),
      answer_key: q.correctAnswer,
      explanation: null,
      topic: null,
      difficulty: "medium",
      marks: 1,
      order_index: i,
      created_at: at,
      figure: null,
      preamble: null,
    });
  });
}

// ─── Archive walking ────────────────────────────────────────────────

rmSync(WORK_DIR, { recursive: true, force: true });
mkdirSync(WORK_DIR, { recursive: true });

const zips = readdirSync(ARCHIVE_DIR).filter((n) => /^(Level|Lev)\s*\d+.*\.zip$/i.test(n));
const plan = [];
let saved = 0;

for (const name of NO_ZIPS ? [] : zips.sort()) {
  const path = join(ARCHIVE_DIR, name);
  const folders = new Map();
  for (const entry of listEntries(path).filter(isCandidate)) {
    const meta = describeEntry(entry);
    if (!meta) continue;
    if (LEVEL && meta.level !== LEVEL) continue;
    const key = `${meta.level}/${meta.semester}/${meta.course}`;
    if (!folders.has(key)) folders.set(key, { meta, entries: [] });
    folders.get(key).entries.push(entry);
  }

  for (const folder of folders.values()) {
    const { level, semester, course } = folder.meta;
    if (COURSE_FILTER.length && !COURSE_FILTER.some((f) => course.toUpperCase().includes(f))) {
      continue;
    }

    const subject = subjectFor(course, level, semester);
    if (!subject) {
      plan.push({ level, semester, course, status: "unmatched-folder" });
      continue;
    }
    const rows = rowsFor(subject, level, semester);
    if (!rows.length) {
      plan.push({ level, semester, course, subject, status: "no-course-row" });
      continue;
    }

    const dir = join(WORK_DIR, `${level}-${semester}-${course.replace(/[^\w]+/g, "_")}`);
    mkdirSync(dir, { recursive: true });
    const entries = folder.entries.slice(0, MAX_PAPERS);
    extractCandidates(path, dir, entries);

    const parsed = [];
    const seen = new Set();
    const sources = [];
    for (const entry of entries) {
      const file = join(dir, entry);
      const fileQuestions = await questionsFromFile(file, subject);
      if (!fileQuestions.length) continue;
      let kept = 0;
      for (const q of fileQuestions) {
        const key = stemKey(q.question);
        if (seen.has(key) || storedStems.has(key)) continue;
        seen.add(key);
        parsed.push(q);
        kept++;
      }
      if (kept) sources.push(`${entry.split("/").pop()} (${kept})`);
    }
    rmSync(dir, { recursive: true, force: true });

    const resolved = await resolvePending(parsed, subject, course);
    if (resolved.questions.length < 3) {
      plan.push({
        level,
        semester,
        course,
        subject,
        status: "no-usable-paper",
        questions: resolved.questions.length,
        unanswered: resolved.pending,
      });
      continue;
    }

    const kept = resolved.questions.slice(0, MAX_QUESTIONS);
    if (APPLY) {
      const result = saveQuiz({
        subject,
        level,
        semester,
        rows,
        parsed: kept,
        sources,
        aiCount: resolved.solved,
      });
      write(".ollin-quizzes.json", quizzes);
      write(".ollin-questions.json", questions);
      write(".ollin-saved-quizzes.json", links);
      for (const q of kept) storedStems.add(stemKey(q.question));
      saved++;
      plan.push({ level, semester, course, subject, status: "saved", ...result, questions: kept.length });
      console.log(
        `  + ${subject} (L${level} S${semester}): ${kept.length} questions, ` +
          `${result.rows} class row(s) — ${result.title}`
      );
    } else {
      plan.push({ level, semester, course, subject, status: "would-save", questions: kept.length, rows: rows.length });
      console.log(
        `  ~ ${subject} (L${level} S${semester}): ${kept.length} questions, ${rows.length} class row(s)`
      );
    }
  }
}

// ─── Loose files ────────────────────────────────────────────────────
// Papers that sit at the top of the archive folder and are named after their
// subject ("Applied Electricity [Nov 2015]@SirJOHNSON.pdf") instead of being
// filed in a course folder. A name is matched only when the whole course name
// is in it; a name with no course in it is left alone rather than guessed.

const ROMAN_NUMERALS = { ii: "2", iii: "3", iv: "4", v: "5", vi: "6" };
const NAME_NOISE = new Set(["and", "the", "of", "in", "for", "on", "to", "a"]);

/** Lower-case words with roman numerals made digits, so "II" and "2" agree. */
function nameTokens(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .map((w) => ROMAN_NUMERALS[w] || w)
    .filter((w) => w && !NAME_NOISE.has(w));
}

const COURSE_TOKENS = courses.map((row) => ({ row, tokens: nameTokens(row.name) }));

/** The course a phrase names, or null when the phrase does not say. */
function courseForPhrase(phrase) {
  const wordSet = new Set(nameTokens(phrase));
  let best = null;
  let tied = false;
  for (const { row, tokens } of COURSE_TOKENS) {
    if (!tokens.length || !tokens.every((w) => wordSet.has(w))) continue;
    if (!best || tokens.length > best.tokens.length) {
      best = { row, tokens };
      tied = false;
    } else if (
      tokens.length === best.tokens.length &&
      words(row.name) !== words(best.row.name)
    ) {
      // Two different courses fit the name equally well: do not pick one.
      tied = true;
    }
  }
  return tied || !best ? null : best.row;
}

const courseForFile = (fileName) =>
  courseForPhrase(fileName.slice(0, fileName.lastIndexOf(".")));

/** A subject the first lines of a paper name in plain words.
 *  These are topics whose own title is not a course name ("Cyber Security
 *  Questions and Answers", "Machine Design MCQ"), so the topic stands in. */
const TOPIC_HINTS = [
  { re: /cyber\s*security|email\s*security|password\s*security|deep\s*web|darknet|security\s*essentials|security\s*tools/i, subject: "Information and Cyber Security" },
  { re: /safety\s*management\s*systems?\b/i, subject: "Introduction To Safety Management" },
  { re: /machine\s*design/i, subject: "Machine Design I" },
  { re: /thermodynamics/i, subject: "Principles of Thermodynamics" },
  { re: /\bmatlab\b/i, subject: "Programming in Matlab/Simulink" },
  { re: /environmental\s*(?:engineering|science)/i, subject: "Principles of Environmental Engineering" },
];

/** A course row for an exact subject name. */
function rowForSubject(subject) {
  return courses.find((c) => words(c.name) === words(subject)) || null;
}

/**
 * The course a paper's own text names. An exam prints "Course Name:" and the
 * title in its header; an answered quiz names the topic in its first lines.
 * Nothing is guessed: a paper with no course and no known topic stays out.
 */
function courseForText(text) {
  const head = text.slice(0, 1500);

  const line = head.match(/course\s*(?:name|title)\s*[:\-]\s*([^\n]{3,80})/i);
  if (line) {
    const row = courseForPhrase(line[1]);
    if (row) return row;
  }

  for (const hint of TOPIC_HINTS) {
    if (!hint.re.test(head)) continue;
    const row = rowForSubject(hint.subject);
    if (row) return row;
  }

  // Last: the course title printed as the heading of the paper. One common
  // word is not enough evidence, so that needs a name of two words or more.
  const row = courseForPhrase(text.slice(0, 800));
  return row && nameTokens(row.name).length >= 2 ? row : null;
}

/** The term most of a subject's class rows sit in. */
function termFor(subject) {
  const same = courses.filter((c) => words(c.name) === words(subject));
  const counts = new Map();
  for (const c of same) {
    const key = `${c.year}/${c.semester}`;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  if (!best) return null;
  const [level, semester] = best[0].split("/").map(Number);
  return { level, semester };
}

if (!process.argv.includes("--no-loose")) {
  const loose = looseFiles(LOOSE_DIR).sort();

  // One quiz per subject, however many papers of it sit loose in the folder.
  const bySubject = new Map();
  let unnamed = 0;

  for (const full of loose) {
    const name = basename(full);
    const { text } = await extractText(full).catch(() => ({ text: "" }));
    // A scanned paper has no text layer: read its page pictures with the AI.
    let scan = null;
    if (OCR && AI && /\.pdf$/i.test(name) && text.replace(/\s/g, "").length < 60) {
      try {
        const { extractExamPages } = await import("./ocr.mjs");
        scan = await extractExamPages(readFileSync(full), { filePath: full });
      } catch (err) {
        plan.push({ file: name, status: "unreadable", error: String(err.message || err).slice(0, 120) });
        continue;
      }
    }
    if (!text && !scan) {
      plan.push({ file: name, status: "unreadable" });
      continue;
    }

    // The file name first, then the header or topic inside the paper, then the
    // course name the page itself prints.
    const row =
      courseForFile(name) ||
      (text ? courseForText(text) : null) ||
      (scan?.subject ? courseForPhrase(scan.subject) : null);
    if (!row) {
      unnamed++;
      continue;
    }
    const subject = row.name;
    if (COURSE_FILTER.length && !COURSE_FILTER.some((f) => subject.toUpperCase().includes(f))) {
      continue;
    }
    const term = termFor(subject);
    if (!term) continue;
    if (LEVEL && term.level !== LEVEL) continue;

    const rows = rowsFor(subject, term.level, term.semester);
    if (!rows.length) {
      plan.push({ file: name, subject, status: "no-course-row" });
      continue;
    }

    const fileQuestions = scan
      ? scan.questions
      : await questionsFromFile(full, subject, text);
    if (!fileQuestions.length) {
      plan.push({ file: name, subject, status: "no-questions" });
      continue;
    }

    const key = `${subject}|${term.level}|${term.semester}`;
    if (!bySubject.has(key)) {
      bySubject.set(key, { subject, ...term, rows, parsed: [], sources: [], seen: new Set() });
    }
    const group = bySubject.get(key);
    let kept = 0;
    for (const q of fileQuestions) {
      const stem = stemKey(q.question);
      if (group.seen.has(stem) || storedStems.has(stem)) continue;
      group.seen.add(stem);
      group.parsed.push(q);
      kept++;
    }
    if (kept) group.sources.push(`${name} (${kept})`);
  }

  for (const group of bySubject.values()) {
    const resolved = await resolvePending(
      group.parsed,
      group.subject,
      group.subject,
      group.sources[0]
    );
    if (resolved.questions.length < 3) {
      plan.push({
        file: group.sources[0] || group.subject,
        subject: group.subject,
        status: "no-usable-paper",
        questions: resolved.questions.length,
        unanswered: resolved.pending,
      });
      continue;
    }
    const kept = resolved.questions.slice(0, MAX_QUESTIONS);
    if (APPLY) {
      const result = saveQuiz({
        subject: group.subject,
        level: group.level,
        semester: group.semester,
        rows: group.rows,
        parsed: kept,
        sources: group.sources,
        aiCount: resolved.solved,
        appendToNewest: true,
      });
      write(".ollin-quizzes.json", quizzes);
      write(".ollin-questions.json", questions);
      write(".ollin-saved-quizzes.json", links);
      for (const q of kept) storedStems.add(stemKey(q.question));
      saved++;
      plan.push({
        subject: group.subject,
        level: group.level,
        semester: group.semester,
        status: "saved",
        ...result,
        questions: kept.length,
      });
      console.log(
        `  + ${group.subject} (L${group.level} S${group.semester}): ${kept.length} questions, ` +
          `${result.rows} class row(s) — ${result.title}`
      );
    } else {
      plan.push({
        subject: group.subject,
        level: group.level,
        semester: group.semester,
        status: "would-save",
        questions: kept.length,
        rows: group.rows.length,
      });
      console.log(
        `  ~ ${group.subject} (L${group.level} S${group.semester}): ${kept.length} questions, ` +
          `${group.rows.length} class row(s)`
      );
    }
  }

  if (unnamed) console.log(`\nloose files with no course in the name: ${unnamed} (left alone)`);
}

writeFileSync(
  join(ROOT, ".ollin-import-local.json"),
  JSON.stringify({ at: now(), mode: APPLY ? "apply" : "dry-run", saved, plan }, null, 2) + "\n"
);

const counts = plan.reduce((acc, p) => {
  acc[p.status] = (acc[p.status] || 0) + 1;
  return acc;
}, {});
console.log(`\n${APPLY ? "saved" : "planned"}: ${saved} | folders: ${JSON.stringify(counts)}`);
