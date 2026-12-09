/**
 * Scan a folder of past-question files and report what each one holds.
 *
 * Read-only: nothing is written into the store. Use it to decide which papers
 * are real questions, which are handouts, and which are scans with no text.
 *
 *   node scripts/past-questions/scan-folder.mjs [folder]
 */

import { readdirSync } from "node:fs";
import { join } from "node:path";
import { extractText } from "./extract.mjs";
import { parseMcqs } from "./parse.mjs";

const DIR = process.argv[2] || "../files";
const TEXT_EXT = new Set([".pdf", ".docx", ".doc", ".txt", ".md"]);

function walk(dir, out) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walk(path, out);
    else if (entry.isFile()) out.push(path);
  }
  return out;
}

const files = walk(DIR, []);
const rows = [];

for (const file of files) {
  const kind = "." + file.slice(file.lastIndexOf(".") + 1).toLowerCase();
  let text = "", pages = 0, err = "";

  try {
    if (TEXT_EXT.has(kind)) {
      const r = await extractText(file);
      text = r.text || "";
      pages = r.pages || 0;
      err = r.error || "";
    }
  } catch (e) {
    err = e.message;
  }

  const { questions } = parseMcqs(text);
  rows.push({
    file: file.split(/[\\\/]/).pop(),
    kind,
    pages,
    chars: text.length,
    questions: questions.length,
    err,
  });
}

rows.sort((a, b) => b.questions - a.questions || b.chars - a.chars);
const withQuestions = rows.filter((r) => r.questions > 0);
const noQuestions = rows.filter((r) => r.questions === 0 && r.chars > 200);
const unreadable = rows.filter((r) => r.questions === 0 && r.chars <= 200);

console.log(
  `${rows.length} files | ${withQuestions.length} hold questions ` +
    `(${withQuestions.reduce((a, r) => a + r.questions, 0)} questions) | ` +
    `${noQuestions.length} have text but parse as nothing | ` +
    `${unreadable.length} unreadable or scans`
);

console.log("\n— hold questions");
for (const r of rows.filter((r) => r.questions > 0)) {
  console.log(
    `${String(r.questions).padStart(4)} q  ${String(r.pages).padStart(4)} p  ${r.file}`
  );
}

console.log(`\n— have text but 0 questions: ${noQuestions.length}`);
for (const r of noQuestions.slice(0, 40)) console.log(`       ${r.file}`);

console.log(`\n— unreadable / scans: ${unreadable.length}`);
for (const r of unreadable.slice(0, 40)) console.log(`       ${r.file}${r.err ? `  [${r.err}]` : ""}`);