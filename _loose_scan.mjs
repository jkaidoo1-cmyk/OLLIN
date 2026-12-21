/** Parallel classification scan of every loose file in ../files. */
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { basename, extname, join } from "node:path";
import { extractText } from "./scripts/past-questions/extract.mjs";
import { parseMcqs, parseStems, stemKey } from "./scripts/past-questions/parse.mjs";

const ROOT = process.cwd();
const DIR = join(ROOT, "..", "files");
const courses = JSON.parse(readFileSync(join(ROOT, ".ollin-courses.json"), "utf8"));
const REPORT = JSON.parse(readFileSync(join(ROOT, ".ollin-past-questions.json"), "utf8"));
const TEXT_EXT = new Set([".pdf", ".docx", ".doc", ".txt"]);

const files = readdirSync(DIR).filter((n) => TEXT_EXT.has(extname(n).toLowerCase()));
console.log("candidate files:", files.length);

const ROMAN = { i: "1", ii: "2", iii: "3", iv: "4", v: "5", vi: "6" };
const words = (text) =>
  String(text || "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").split(" ")
    .map((w) => ROMAN[w] || w).filter((w) => w && w !== "and" && w !== "the" && w !== "of").join(" ");
const NAME_NOISE = new Set(["and", "the", "of", "in", "for", "on", "to", "a"]);
const nameTokens = (text) => String(text || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").split(" ")
  .map((w) => ROMAN[w] || w).filter((w) => w && !NAME_NOISE.has(w));
const COURSE_TOKENS = courses.map((row) => ({ row, tokens: nameTokens(row.name) }));
function courseForPhrase(phrase) {
  const wordSet = new Set(nameTokens(phrase));
  let best = null, tied = false;
  for (const { row, tokens } of COURSE_TOKENS) {
    if (!tokens.length || !tokens.every((w) => wordSet.has(w))) continue;
    if (!best || tokens.length > best.tokens.length) { best = { row, tokens }; tied = false; }
    else if (tokens.length === best.tokens.length && words(row.name) !== words(best.row.name)) tied = true;
  }
  return tied || !best ? null : best.row;
}
const TOPIC_HINTS = [
  { re: /cyber\s*security|email\s*security|password\s*security|deep\s*web|darknet|security\s*essentials|security\s*tools/i, subject: "Information and Cyber Security" },
  { re: /safety\s*management\s*systems?\b/i, subject: "Introduction To Safety Management" },
  { re: /machine\s*design/i, subject: "Machine Design I" },
  { re: /thermodynamics/i, subject: "Principles of Thermodynamics" },
  { re: /\bmatlab\b/i, subject: "Programming in Matlab/Simulink" },
  { re: /environmental\s*(?:engineering|science)/i, subject: "Principles of Environmental Engineering" },
];
const rowForSubject = (subject) => courses.find((c) => words(c.name) === words(subject)) || null;
function courseForText(text) {
  const head = text.slice(0, 1500);
  const line = head.match(/course\s*(?:name|title)\s*[:\-]\s*([^\n]{3,80})/i);
  if (line) { const row = courseForPhrase(line[1]); if (row) return row; }
  for (const hint of TOPIC_HINTS) if (hint.re.test(head)) { const row = rowForSubject(hint.subject); if (row) return row; }
  const row = courseForPhrase(text.slice(0, 800));
  return row && nameTokens(row.name).length >= 2 ? row : null;
}
function termFor(subject) {
  const same = courses.filter((c) => words(c.name) === words(subject));
  const counts = new Map();
  for (const c of same) { const key = `${c.year}/${c.semester}`; counts.set(key, (counts.get(key) || 0) + 1); }
  const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  if (!best) return null;
  const [level, semester] = best[0].split("/").map(Number);
  return { level, semester };
}

const out = [];
let idx = 0;
async function worker() {
  while (idx < files.length) {
    const name = files[idx++];
    const full = join(DIR, name);
    let text = "", pages = 0, err = "";
    try { const r = await extractText(full); text = r.text || ""; pages = r.pages || 0; } catch (e) { err = String(e.message || e); }
    const clean = text.trim();
    const scan = clean.replace(/\s/g, "").length < 60;
    const row = scan ? courseForPhrase(name.slice(0, name.lastIndexOf("."))) : (courseForPhrase(name.slice(0, name.lastIndexOf("."))) || courseForText(clean));
    const subject = row?.name || null;
    const term = subject ? termFor(subject) : null;
    const parsed = scan ? { questions: [] } : parseMcqs(text, { maxQuestions: 5000 });
    const stems = scan ? { questions: [] } : parseStems(text);
    out.push({
      file: name, pages, chars: clean.length, scan, err,
      subject, level: term?.level ?? null, semester: term?.semester ?? null,
      mcq: parsed.questions.length, stems: stems.questions.length,
      hash: null,
    });
    if (out.length % 50 === 0) console.log("scanned", out.length, "/", files.length);
  }
}
await Promise.all(Array.from({ length: 16 }, worker));
out.sort((a, b) => a.file.localeCompare(b.file));
writeFileSync(join(ROOT, ".cache", "loose-scan.json"), JSON.stringify(out, null, 1));

const matched = out.filter((x) => x.subject);
const bySubject = new Map();
for (const x of matched) {
  const k = `${x.subject} | L${x.level} S${x.semester}`;
  bySubject.set(k, (bySubject.get(k) || 0) + 1);
}
console.log("total", out.length, "scan", out.filter((x) => x.scan).length, "matched", matched.length, "unmatched", out.length - matched.length);
console.log("matched with local mcq>0", matched.filter((x) => x.mcq > 0).length, "stems>0", matched.filter((x) => x.stems > 0).length);
console.log("subjects:");
for (const [k, n] of [...bySubject.entries()].sort((a, b) => b[1] - a[1])) console.log(`  ${n}  ${k}`);
