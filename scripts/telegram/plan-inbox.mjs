#!/usr/bin/env node
/**
 * Telegram inbox → what would be imported.
 *
 * Reads ../telegram-inbox/<channel>/manifest.json (written by fetch-channels.py),
 * pulls the text out of every paper, counts the questions that can actually be
 * read without an AI key, and says which course each file belongs to — the same
 * decision `import-local.mjs` makes for the archive folders, but taken from the
 * caption and filename instead of a folder path.
 *
 * This writes nothing. It is the review step before the papers are filed.
 *
 * Usage:
 *   node scripts/telegram/plan-inbox.mjs
 *   node scripts/telegram/plan-inbox.mjs --channel Sir_JOHNSON1 --verbose
 */

import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, basename } from "node:path";
import { extractText } from "../past-questions/extract.mjs";
import { parseMcqs } from "../past-questions/parse.mjs";

const ROOT = process.cwd();
const INBOX = join(ROOT, "..", "telegram-inbox");
const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : null;
};
const CHANNEL = flag("--channel");
const VERBOSE = args.includes("--verbose");

const read = (name) => JSON.parse(readFileSync(join(ROOT, name), "utf-8"));
const courses = read(".ollin-courses.json");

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

/** Distinct course names, so one subject counts once however many classes sit it. */
const subjectNames = new Map();
for (const course of courses) {
  const key = words(course.name);
  if (!key) continue;
  if (!subjectNames.has(key)) subjectNames.set(key, { name: course.name, rows: [] });
  subjectNames.get(key).rows.push(course);
}

/**
 * The course a paper belongs to, from its caption first and its filename second.
 * A caption usually carries the course name verbatim ("FLUID MECHANICS —
 * PAST QUESTIONS"), so the longest course name found in the text wins.
 */
function matchSubject(text) {
  const haystack = ` ${words(text)} `;
  let best = null;
  for (const [key, value] of subjectNames) {
    if (!haystack.includes(` ${key} `)) continue;
    if (!best || key.length > words(best.name).length) best = value;
  }
  return best;
}

function levelFor(rows, paperText) {
  const years = [...new Set(rows.map((r) => r.year).filter((y) => y != null))];
  if (years.length === 1) return { level: years[0], how: "course row" };
  // Several classes sit it: the paper's own header ("LEVEL 300") decides.
  const stated = /\blevel\s*([1-4])\s*0{2}\b/i.exec(paperText || "");
  if (stated) {
    const level = Number(stated[1]);
    if (years.includes(level)) return { level, how: "paper header" };
  }
  return { level: years[0] ?? null, how: years.length ? "first listed year" : "unknown" };
}

if (!existsSync(INBOX)) {
  console.log(`No inbox yet: ${INBOX}\nRun scripts/telegram/fetch-channels.py first.`);
  process.exit(0);
}

const channels = readdirSync(INBOX, { withFileTypes: true })
  .filter((d) => d.isDirectory() && !d.name.startsWith("_"))
  .map((d) => d.name)
  .filter((name) => !CHANNEL || name.toLowerCase() === CHANNEL.toLowerCase());

let files = 0;
let matched = 0;
let questions = 0;
const unmatched = [];

for (const channel of channels) {
  const dir = join(INBOX, channel);
  const manifestPath = join(dir, "manifest.json");
  if (!existsSync(manifestPath)) continue;
  const manifest = JSON.parse(readFileSync(manifestPath, "utf-8"));
  const posts = Array.isArray(manifest.posts) ? manifest.posts : [];
  console.log(`\n${channel} — ${posts.length} file(s)`);

  for (const post of posts) {
    const path = join(dir, post.file || "");
    if (!post.file || !existsSync(path)) continue;
    files += 1;

    let extracted;
    try {
      extracted = await extractText(path);
    } catch (error) {
      console.log(`  ! ${post.file}: cannot read (${error.message})`);
      unmatched.push({ channel, file: post.file, why: "unreadable" });
      continue;
    }
    const text = extracted?.text || "";
    if (extracted?.error || !text.trim()) {
      console.log(`  ! ${post.file}: no readable text (${extracted?.error || "empty"})`);
      unmatched.push({ channel, file: post.file, why: "no text (scan?)" });
      continue;
    }

    const { questions: parsed } = parseMcqs(text);
    const subject = matchSubject(`${post.caption || ""} ${basename(post.file || "")}`)
      || matchSubject(text.slice(0, 1500));

    if (!subject) {
      unmatched.push({ channel, file: post.file, why: "no course name", questions: parsed.length });
      console.log(`  ? ${post.file} — no course in caption/filename (${parsed.length} questions read)`);
      continue;
    }

    matched += 1;
    questions += parsed.length;
    const { level, how } = levelFor(subject.rows, text);
    const terms = [...new Set(subject.rows.map((r) => `${r.year ?? "?"}/S${r.semester ?? "?"}`))];
    console.log(
      `  ✓ ${post.file}\n    → ${subject.name}  level ${level ?? "?"} (${how})  ` +
        `${parsed.length} questions  classes: ${terms.join(", ")}`
    );
    if (VERBOSE && parsed.length) {
      for (const q of parsed.slice(0, 3)) console.log(`      · ${q.question.slice(0, 90)}`);
    }
  }
}

console.log(
  `\n${files} file(s), ${matched} matched to a course, ${questions} readable question(s), ` +
    `${unmatched.length} needing a decision.`
);
if (unmatched.length) {
  console.log("Unmatched:");
  for (const entry of unmatched) console.log(`  - ${entry.channel}/${entry.file} (${entry.why})`);
}
