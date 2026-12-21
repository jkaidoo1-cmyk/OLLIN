/**
 * Export questions that were not in the first review list to numbered files.
 * Writes .cache/review2/q0001.txt ... and .cache/review2/index.json.
 */
import { readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";

const READ = (n) => JSON.parse(readFileSync(n, "utf8"));
const questions = READ(".ollin-questions.json");
const quizzes = READ(".ollin-quizzes.json");
const oldIndex = READ(".cache/review/index.json");
const oldIds = new Set(Object.values(oldIndex));
const quizById = new Map(quizzes.map((q) => [q.id, q]));
const PER_FILE = 100;
const DIR = ".cache/review2";
rmSync(DIR, { recursive: true, force: true });
mkdirSync(DIR, { recursive: true });

const sorted = questions
  .filter((q) => !oldIds.has(q.id))
  .sort((a, b) => {
    const t = String(quizById.get(a.quiz_id)?.title || "").localeCompare(String(quizById.get(b.quiz_id)?.title || ""));
    if (t) return t;
    const z = String(a.quiz_id).localeCompare(String(b.quiz_id));
    if (z) return z;
    return (a.order_index ?? 0) - (b.order_index ?? 0);
  });

const clip = (s, n) => {
  const t = String(s ?? "").replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n)} …[+${t.length - n}]` : t;
};
const index = {};
let fileNo = 0;
let buf = [];
let count = 0;

function flush() {
  if (!buf.length) return;
  fileNo++;
  writeFileSync(`${DIR}/q${String(fileNo).padStart(4, "0")}.txt`, buf.join("\n") + "\n");
  buf = [];
}

for (const q of sorted) {
  count++;
  index[count] = q.id;
  const quiz = quizById.get(q.quiz_id);
  const opts = Array.isArray(q.options) ? q.options : [];
  const lines = [];
  lines.push(`#${count} [${q.id}] ${q.question_type} | ${quiz?.title || q.quiz_id}`);
  lines.push(`Q: ${clip(q.question_text, 900)}`);
  if (opts.length) lines.push(`O: ${opts.map((o, i) => `${String.fromCharCode(65 + i)}) ${clip(o, 140)}`).join(" | ")}`);
  if (q.figure) lines.push(`FIG: yes`);
  if (q.preamble) lines.push(`PRE: ${clip(q.preamble, 300)}`);
  const type = q.question_type;
  if (type === "multiple_choice") lines.push(`A: ${clip(q.answer_key ?? opts[Number(q.correct_answer)] ?? "", 140)}`);
  else lines.push(`A: ${clip(q.answer_key ?? q.correct_answer, 300)}`);
  if (q.explanation) lines.push(`E: ${clip(q.explanation, 200)}`);
  lines.push("");
  buf.push(...lines);
  count % PER_FILE === 0 && flush();
}
flush();
writeFileSync(`${DIR}/index.json`, JSON.stringify(index, null, 1));
console.log(`wrote ${fileNo} files, ${count} questions`);
