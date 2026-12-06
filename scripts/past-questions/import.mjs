#!/usr/bin/env node
/**
 * Past-question pipeline: archive → quizzes.
 *
 * The Uhall archive zips hold one folder per course ("Level 400/Semester 2/
 * COURSE NAME/Past Questions/…"). This walks those folders, reads each paper,
 * asks the app's own exam extractor for its questions and answers, and saves
 * the result as a test quiz on every course row that teaches that subject —
 * so a course shared by several programmes reaches all of its classes.
 *
 * The extraction is the app's, not a second implementation: POST
 * /api/generate-questions with mode=exam, the same route the upload form uses.
 *
 * Usage:
 *   node scripts/past-questions/import.mjs --dry-run            # plan only
 *   node scripts/past-questions/import.mjs --level 100          # one level
 *   node scripts/past-questions/import.mjs --courses "CALCULUS" # one subject
 *   node scripts/past-questions/import.mjs --save               # write quizzes
 *
 * Flags: --level, --courses <substr,...>, --papers <n> (per course, default 1),
 *        --limit <n> (quizzes per run), --save, --dry-run, --base <url>.
 *
 * Idempotent: a quiz id is derived from the course row and the subject, so a
 * re-run replaces that quiz instead of publishing a second copy.
 */

import { execFileSync } from "node:child_process";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  describeEntry,
  extractCandidates,
  extractText,
  isCandidate,
  listEntries,
} from "./extract.mjs";
import { parseMcqs, stemKey } from "./parse.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const ARCHIVE_DIR = join(ROOT, "..");
const WORK_DIR = join(ROOT, ".cache", "past-questions");
const REPORT = join(ROOT, ".ollin-past-questions.json");
const PROGRESS = join(ROOT, ".ollin-past-questions.log");

/** A run takes tens of minutes: every line is flushed to disk as it happens. */
function note(line) {
  appendFileSync(PROGRESS, line + "\n");
  console.log(line);
}

const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : null;
};
const has = (name) => args.includes(name);

const LEVEL = flag("--level") ? Number(flag("--level")) : null;
const COURSE_FILTER = (flag("--courses") || "")
  .split(",")
  .map((s) => s.trim().toUpperCase())
  .filter(Boolean);
const PAPERS_PER_COURSE = Number(flag("--papers") || 1);
const LIMIT = flag("--limit") ? Number(flag("--limit")) : Infinity;
const SAVE = has("--save");
const MATCH_ONLY = has("--match-only");
const RESET = has("--reset");
const BASE = flag("--base") || "http://localhost:63754";
const PAUSE_MS = Number(flag("--pause") || 6500); // the route allows 10 calls/min

const EMAIL = process.env.OLLIN_ADMIN_EMAIL || "jkaidoo1@mail.com";
const PASSWORD = process.env.OLLIN_ADMIN_PASSWORD || "OllinAdmin1598";

// ─── Subject matching ────────────────────────────────────────────────

/** "Basic Mechanics 2 (Dynamics)" and "Basic Mechanics II" compare equal. */
const ROMAN = { i: "1", ii: "2", iii: "3", iv: "4", v: "5", vi: "6" };

function words(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .map((w) => ROMAN[w] || w)
    .filter((w) => w && w !== "and" && w !== "the" && w !== "of");
}

/** The numbers a title carries: "Communication Skills II" → {2}. */
function numerals(set) {
  const out = new Set();
  for (const w of set) if (/^\d+$/.test(w)) out.add(w);
  return out;
}

function similarity(a, b) {
  const A = new Set(words(a));
  const B = new Set(words(b));
  if (!A.size || !B.size) return 0;

  // "Communication Skills I" and "… II" share every word but the number, and
  // they are different courses: a number on both sides must agree.
  const an = numerals(A);
  const bn = numerals(B);
  if (an.size && bn.size) {
    for (const n of an) if (!bn.has(n)) return 0;
  }

  // A word counts when it is the same, or a prefix of the other ("TRIG" for
  // "Trigonometry", "Intro." for "Introduction") — the archive abbreviates.
  let shared = 0;
  for (const w of A) {
    if (B.has(w)) {
      shared++;
      continue;
    }
    for (const other of B) {
      if (w.length >= 3 && other.length >= 3 && (w.startsWith(other) || other.startsWith(w))) {
        shared++;
        break;
      }
    }
  }

  // How much of the archive's folder name the course explains, with overlap
  // breaking ties: "Linear Algebra & Trigonometry" beats "Linear Algebra" for
  // a folder called "LINEAR ALGEBRA & TRIG".
  const coverage = shared / A.size;
  const jaccard = shared / (A.size + B.size - shared);
  return 0.8 * coverage + 0.2 * jaccard;
}

/** The course code a paper states on its face: "COURSE NO : EL 152". */
function statedCode(text) {
  const m = text.match(
    /course\s*(?:no|number|code)\s*[:.\-]?\s*((?:[A-Z]{2,4}|\d)[A-Z0-9 \/&.+\-]{0,40}\d{2,3})/i
  );
  if (!m) return null;
  const first = m[1].split(/[/&+]/)[0].trim().toUpperCase();
  const norm = first.replace(/[^A-Z0-9]/g, "");
  return norm.length >= 4 ? norm : null;
}

const normCodeValue = (v) => String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, "");

/**
 * The course rows this subject is taught as. A subject shared by programmes is
 * one row per programme; all of them are returned so every class gets a copy.
 *
 * A class only gets a copy when it is offering the course in this semester AND
 * the catalogue carries a code for it: a row with no code is not a registered
 * offering, so a quiz saved against it would sit under a class that is not
 * taking the course.
 */
function classesFor(folder, year, courses, paperTexts, semester) {
  const offered = courses.filter(
    (c) =>
      c.code &&
      (c.year ?? null) === year &&
      (semester == null || (c.semester ?? null) === semester || (c.semester ?? null) === null)
  );
  const codes = new Set(paperTexts.map(statedCode).filter(Boolean));

  const byCode = offered.filter((c) => codes.has(normCodeValue(c.code)));
  if (byCode.length) {
    // The code names the subject; other programmes' copies carry their own
    // prefix, so match by title among the same year.
    const name = byCode[0].name;
    const rows = offered.filter((c) => similarity(name, c.name) >= 0.75);
    // A code printed on the paper can name a course the catalogue places in
    // another year; fall through to the title match rather than report none.
    if (rows.length) return { subject: name, matchedBy: "code", rows };
  }

  const folderNumerals = numerals(new Set(words(folder)));
  let best = null;
  for (const course of offered) {
    // Direction matters: cover the archive's folder name with the course's
    // words, so a long catalogue title is not punished for its extra words.
    let score = similarity(folder, course.name);
    if (!score) continue;
    // "STRENGTH OF MATERIALS" is part one unless it says otherwise; a numbered
    // course is a weaker guess than an unnumbered one — and a folder that says
    // "2" is not a course that does not mention a number.
    const courseNumerals = numerals(new Set(words(course.name)));
    if (!folderNumerals.size && courseNumerals.size) score *= 0.7;
    if (folderNumerals.size && !courseNumerals.size) score *= 0.8;
    if (!best || score > best.score) best = { course, score };
  }
  // The archive uses shorter names than the catalogue ("Psychology" for
  // "General Psychology", "Thermodynamics" for "Chemical Thermodynamics").
  // A weak match is still reported as weak so a wrong one can be spotted.
  // The archive files a course under the level it is sat in, which is not
  // always the year the catalogue records ("Research Methods and Ethics in
  // Science" is listed at year 3). Look outside the year, but only accept a
  // strong match there.
  let otherYear = false;
  if (!best || best.score < 0.5) {
    for (const course of courses) {
      if (!course.code) continue;
      if (semester != null && (course.semester ?? null) !== semester) continue;
      if ((course.year ?? null) === year) continue;
      const score = similarity(folder, course.name);
      if (score >= 0.6 && (!best || score > best.score)) {
        best = { course, score };
        otherYear = true;
      }
    }
    if (!best || best.score < 0.6) {
      return { subject: null, matchedBy: null, rows: [], best: best?.score ?? 0 };
    }
  }
  const name = best.course.name;
  // Every class of the subject lives in the year the catalogue gives it.
  const targetYear = otherYear ? (best.course.year ?? null) : year;
  return {
    subject: name,
    matchedBy: otherYear ? "title-other-year" : best.score >= 0.6 ? "title" : "title-weak",
    score: best.score,
    rows: courses.filter(
      (c) =>
        c.code &&
        (c.year ?? null) === targetYear &&
        (semester == null || (c.semester ?? null) === semester || (c.semester ?? null) === null) &&
        similarity(name, c.name) >= 0.95
    ),
  };
}

// ─── Archive walking ─────────────────────────────────────────────────

function archiveZips() {
  const out = [];
  for (const name of readdirSync(ARCHIVE_DIR)) {
    if (!/\.zip$/i.test(name)) continue;
    const m = name.match(/Level\s*(\d{3})/i);
    if (!m) continue;
    const zipLevel = Number(m[1]);
    if (LEVEL && LEVEL !== zipLevel) continue;
    out.push({ level: zipLevel, path: join(ARCHIVE_DIR, name) });
  }
  return out.sort((a, b) => a.level - b.level);
}

/** Group a level's papers by course folder. */
function courseFolders(zip) {
  const entries = listEntries(zip.path).filter(isCandidate);
  const groups = new Map();
  for (const entry of entries) {
    const meta = describeEntry(entry);
    if (!meta) continue;
    if (LEVEL && meta.level !== LEVEL) continue;
    const key = meta.key;
    if (!groups.has(key)) {
      groups.set(key, {
        key,
        level: meta.level,
        semester: meta.semester,
        course: meta.course,
        entries: [],
      });
    }
    groups.get(key).entries.push(entry);
  }
  if (COURSE_FILTER.length) {
    for (const [key, group] of groups) {
      const hay = group.course.toUpperCase();
      if (!COURSE_FILTER.some((f) => hay.includes(f))) groups.delete(key);
    }
  }
  return [...groups.values()];
}

// ─── App calls ───────────────────────────────────────────────────────

let cookie = "";

async function login() {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-local-mode": "true" },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });
  if (!res.ok) throw new Error(`login failed: ${res.status} ${await res.text()}`);
  cookie = (res.headers.getSetCookie?.() || []).map((c) => c.split(";")[0]).join("; ");
  if (!cookie) throw new Error("login returned no session cookie");
}

async function extractWithAI(text, fileName) {
  const res = await fetch(`${BASE}/api/generate-questions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-local-mode": "true",
      Cookie: cookie,
    },
    body: JSON.stringify({ mode: "exam", material_text: text, file_name: fileName }),
  });
  const raw = await res.text();
  if (res.status === 429) throw new Error("throttled");
  if (!res.ok) throw new Error(`extract ${res.status}: ${raw.slice(0, 240)}`);

  // The route streams a keep-alive envelope: blank lines, then one JSON body.
  const start = raw.search(/[{\[]/);
  if (start < 0) throw new Error("extract returned no JSON");
  let parsed;
  try {
    parsed = JSON.parse(raw.slice(start));
  } catch {
    throw new Error("extract returned malformed JSON");
  }
  const payload = parsed.body ?? parsed;
  if (payload.error) throw new Error(`extract: ${String(payload.error).slice(0, 200)}`);

  return (payload.questions || []).map((q) => ({
    question: String(q.question || "").trim(),
    type: q.type || "multiple_choice",
    options: Array.isArray(q.options) ? q.options.map(String) : null,
    correct_answer: String(q.correctAnswer ?? ""),
    answer_key: q.answerKey ?? null,
    explanation: q.explanation ?? null,
  }));
}

/**
 * The AI call fails transiently often enough that a single attempt would lose
 * whole papers: the provider drops connections, and the route's own throttle
 * answers 429 when several papers are extracted back to back.
 */
async function extractWithRetry(text, fileName, tries = 3) {
  let last = null;
  for (let attempt = 1; attempt <= tries; attempt++) {
    try {
      const questions = await extractWithAI(text, fileName);
      if (questions.length) return questions;
      last = new Error("no questions returned");
    } catch (err) {
      last = err;
      // The route allows ten calls a minute; waiting is cheaper than losing
      // the paper. Any other failure is retried once more, then reported —
      // the archive has hundreds of papers and one slow one must not stall them.
      if (/throttled/.test(err.message)) {
        await sleep(30_000);
        continue;
      }
    }
    if (attempt < tries) await sleep(5_000);
  }
  throw last ?? new Error("extraction failed");
}

async function saveQuiz({ id, title, description, courseId, questions }) {
  const res = await fetch(`${BASE}/api/quizzes`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-local-mode": "true",
      Cookie: cookie,
    },
    body: JSON.stringify({
      title,
      questions,
      quiz: {
        id,
        title,
        description,
        course_id: courseId,
        status: "published",
        passing_score: 50,
        max_attempts: 3,
        show_answers_after: "after_completion",
        shuffle_questions: false,
        shuffle_options: false,
      },
    }),
  });
  const raw = await res.text();
  if (!res.ok) throw new Error(`save ${res.status}: ${raw.slice(0, 240)}`);
  const start = raw.search(/[{\[]/);
  const parsed = JSON.parse(raw.slice(start));
  // A quiz only appears on Test quizzes once it is linked to its course, so the
  // link is part of saving it — the earlier runs left the quizzes orphaned.
  if (courseId) {
    await fetch(`${BASE}/api/saved-quizzes`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-local-mode": "true",
        Cookie: cookie,
      },
      body: JSON.stringify({ quiz_id: id, course_id: courseId }),
    }).catch(() => { /* the sync script can re-link later */ });
  }
  return parsed.body ?? parsed;
}

// ─── Main ────────────────────────────────────────────────────────────

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const courses = JSON.parse(readFileSync(join(ROOT, ".ollin-courses.json"), "utf8"));
mkdirSync(WORK_DIR, { recursive: true });

const zips = archiveZips();
console.log(
  `archives: ${zips.map((z) => `L${z.level}`).join(", ")} | courses: ${courses.length}` +
    ` | mode: ${SAVE ? "save" : "dry run"}`
);

// `--why "name"` explains one folder's match without touching anything.
if (flag("--why")) {
  const name = flag("--why");
  const year = Number(flag("--year") || 2);
  const folderWords = new Set(words(name));
  const folderNums = numerals(folderWords);
  const ranked = JSON.parse(readFileSync(join(ROOT, ".ollin-courses.json"), "utf8"))
    .filter((c) => (c.year ?? null) === year)
    .map((c) => ({ course: c, score: similarity(name, c.name) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 6);
  console.log(`folder "${name}" year ${year} words=${[...folderWords].join(",")} nums=${[...folderNums].join(",")}`);
  for (const r of ranked) {
    console.log(
      `  ${r.score.toFixed(2)}  ${r.course.name}  words=${[...words(r.course.name)].join(",")}`
    );
  }
  process.exit(0);
}

await login();

/**
 * Quizzes this pipeline wrote are all `pq-…`. A reset removes them so a run
 * after a matching fix cannot leave a copy attached to the wrong class.
 */
async function resetQuizzes() {
  const res = await fetch(`${BASE}/api/quizzes`, {
    headers: { "x-local-mode": "true", Cookie: cookie },
  });
  const raw = await res.text();
  const start = raw.search(/[{\[]/);
  const parsed = JSON.parse(raw.slice(start));
  const rows = (parsed.body ?? parsed).quizzes || parsed.quizzes || [];
  const mine = rows.filter((q) => String(q.id).startsWith("pq-"));
  for (const quiz of mine) {
    await fetch(`${BASE}/api/quizzes/${quiz.id}`, {
      method: "DELETE",
      headers: { "x-local-mode": "true", Cookie: cookie },
    });
  }
  note(`reset: removed ${mine.length} past-question quiz(zes)`);
}

/** Ids already stored, so a re-run resumes instead of re-extracting. */
const existingIds = new Set();

async function loadExistingIds() {
  const res = await fetch(`${BASE}/api/quizzes`, {
    headers: { "x-local-mode": "true", Cookie: cookie },
  });
  const raw = await res.text();
  const start = raw.search(/[{\[]/);
  const parsed = JSON.parse(raw.slice(start));
  const rows = (parsed.body ?? parsed).quizzes || [];
  for (const quiz of rows) existingIds.add(String(quiz.id));
}

if (RESET) await resetQuizzes();
await loadExistingIds();

const report = {
  started_at: new Date().toISOString(),
  mode: SAVE ? "save" : "dry-run",
  courses: [],
};

let saved = 0;
let attempts = 0;

for (const zip of zips) {
  const folders = courseFolders(zip);
  console.log(`\nL${zip.level}: ${folders.length} course folders with papers`);

  for (const folder of folders) {
    if (saved >= LIMIT) break;

    if (MATCH_ONLY) {
      const m = classesFor(folder.course, folder.level / 100, courses, [], folder.semester);
      note(
        `  ${m.rows.length ? "ok" : "??"} ${folder.course} → ${m.subject ?? "(none)"} ` +
          `[${m.rows.length} class(es)]` +
          (m.rows.length ? ` ${m.rows.slice(0, 3).map((r) => r.code || r.name).join(", ")}` : ` best ${m.best?.toFixed?.(2) ?? 0}`)
      );
      report.courses.push({
        course: folder.course,
        level: folder.level,
        semester: folder.semester,
        status: m.rows.length ? "matched" : "unmatched",
        subject: m.subject,
        matchedBy: m.matchedBy,
        classes: m.rows.map((r) => ({ id: r.id, code: r.code, name: r.name })),
      });
      continue;
    }

    const papers = folder.entries.slice(0, PAPERS_PER_COURSE);
    const dir = join(WORK_DIR, `L${folder.level}-S${folder.semester}-${folder.course.replace(/[^\w]+/g, "_")}`);
    mkdirSync(dir, { recursive: true });
    extractCandidates(zip.path, dir, papers);

    const texts = [];
    const sources = [];
    for (const entry of papers) {
      const path = join(dir, entry);
      if (!existsSync(path)) continue;
      const { text, error } = await extractText(path);
      if (error || !text || text.trim().length < 200) continue;
      texts.push(text);
      sources.push(entry.split("/").pop());
    }

    if (!texts.length) {
      note(`  -- ${folder.course}: no readable text`);
      report.courses.push({
        course: folder.course,
        level: folder.level,
        semester: folder.semester,
        status: "unreadable",
        papers: papers.map((p) => p.split("/").pop()),
      });
      continue;
    }

    const match = classesFor(folder.course, folder.level / 100, courses, texts, folder.semester);
    if (!match.rows.length) {
      note(
        `  ?? ${folder.course}: no course row (best ${match.best?.toFixed?.(2) ?? "0.00"}), ` +
          `${texts.length} readable paper(s)`
      );
      report.courses.push({
        course: folder.course,
        level: folder.level,
        semester: folder.semester,
        status: "unmatched",
        papers: sources,
      });
      continue;
    }

    const slug = `${folder.level}-${folder.semester}-${match.subject.replace(/[^\w]+/g, "-").toLowerCase()}`;
    const pending = match.rows.filter((row) => !existingIds.has(`pq-${row.id}-${slug}`));
    if (!pending.length) {
      note(`  = ${folder.course} → ${match.subject}: already saved (${match.rows.length} class(es))`);
      report.courses.push({
        course: folder.course,
        level: folder.level,
        semester: folder.semester,
        status: "already-saved",
        subject: match.subject,
        classes: match.rows.length,
      });
      continue;
    }

    // Local parsing first: a paper that states its own answer key needs no AI
    // call, and its questions are verbatim from the paper.
    let questions = [];
    let via = "local";
    for (const text of texts) {
      const { questions: parsed } = parseMcqs(text, { maxQuestions: 200 });
      for (const q of parsed) {
        const optionTexts = q.choices.map((c) => c.text);
        questions.push({
          question: q.question,
          type: "multiple_choice",
          options: optionTexts,
          correct_answer: String(optionTexts.indexOf(q.correctAnswer)),
          answer_key: q.correctAnswer,
          explanation: null,
        });
      }
    }

    if (questions.length < 3) {
      via = "ai";
      questions = [];
      for (const text of texts) {
        attempts++;
        try {
          questions.push(...(await extractWithRetry(text, sources[0])));
        } catch (err) {
          note(`  !! ${folder.course}: ${err.message}`);
        }
        await sleep(PAUSE_MS);
      }
    }

    // One paper's questions are repeated across its siblings; keep the first.
    const seen = new Set();
    questions = questions.filter((q) => {
      if (!q.question || q.correct_answer === "") return false;
      const key = stemKey(q.question);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    if (questions.length < 3) {
      note(`  -- ${folder.course}: only ${questions.length} usable question(s)`);
      report.courses.push({
        course: folder.course,
        level: folder.level,
        semester: folder.semester,
        status: "no-questions",
        subject: match.subject,
        papers: sources,
        questions: questions.length,
      });
      continue;
    }

    note(
      `  ok ${folder.course} → ${match.subject}: ${questions.length} questions ` +
        `(${via}), ${match.rows.length} class(es): ` +
        match.rows.slice(0, 4).map((r) => r.code || r.name).join(", ") +
        (match.rows.length > 4 ? "…" : "")
    );

    if (SAVE) {
      for (const row of pending) {
        if (saved >= LIMIT) break;
        const id = `pq-${row.id}-${slug}`;
        try {
          await saveQuiz({
            id,
            title: `${match.subject} — Past Questions`,
            description:
              `${questions.length} question${questions.length === 1 ? "" : "s"} extracted from ` +
              `${sources.join(", ")} (${folder.level} level, semester ${folder.semester}).`,
            courseId: row.id,
            questions: questions.map((q, i) => ({
              ...q,
              id: `${id}-q${i}`,
              order_index: i,
              difficulty: "medium",
              marks: 1,
            })),
          });
          saved++;
          existingIds.add(id);
        } catch (err) {
          note(`  !! save ${row.code || row.name}: ${err.message}`);
        }
      }
    }

    report.courses.push({
      course: folder.course,
      level: folder.level,
      semester: folder.semester,
      status: "ok",
      subject: match.subject,
      matchedBy: match.matchedBy,
      papers: sources,
      questions: questions.length,
      via,
      classes: match.rows.map((r) => ({ id: r.id, code: r.code, name: r.name })),
    });

    rmSync(dir, { recursive: true, force: true });
  }
}

report.finished_at = new Date().toISOString();
report.saved = saved;
report.ai_calls = attempts;
writeFileSync(REPORT, JSON.stringify(report, null, 2) + "\n");

const counts = report.courses.reduce((acc, c) => {
  acc[c.status] = (acc[c.status] || 0) + 1;
  return acc;
}, {});
note(`\nreport → ${REPORT}`);
note(`courses: ${JSON.stringify(counts)} | quizzes saved: ${saved}`);