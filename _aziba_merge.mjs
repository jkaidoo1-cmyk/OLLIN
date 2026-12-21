/** Rebuild the AZIBA entry in .cache/loose-extracted.json from all OCR page parts. */
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { toParsed } from "./scripts/past-questions/ocr.mjs";

const FILE = "50+ Answered MCQs @AZIBA.pdf";
const SUBJECT = "Web Programming";
const buf = readFileSync(`../files/${FILE}`);
const hash = createHash("sha1").update(buf).digest("hex").slice(0, 16);
const dir = ".cache/ocrq";
const names = readdirSync(dir).filter((n) => n.startsWith(`${hash}-p`) && n.endsWith(".json"));
names.sort((a, b) => Number(a.match(/-p(\d+)\.json/)[1]) - Number(b.match(/-p(\d+)\.json/)[1]));
const raw = [];
for (const name of names) {
  const part = JSON.parse(readFileSync(`${dir}/${name}`, "utf8"));
  for (const q of part.questions || []) raw.push(toParsed(q, SUBJECT));
}
const questions = raw.filter(Boolean).filter((q) => q.question && q.question.length >= 12 && (q.correctAnswer || "").length >= 1);
console.log("parts", names.length, "raw", raw.length, "kept", questions.length);
const extracted = JSON.parse(readFileSync(".cache/loose-extracted.json", "utf8"));
const i = extracted.findIndex((x) => x.file === FILE);
const entry = { file: FILE, subject: SUBJECT, level: 1, semester: 2, questions };
if (i >= 0) extracted[i] = entry; else extracted.push(entry);
writeFileSync(".cache/loose-extracted.json", JSON.stringify(extracted, null, 1));
console.log("updated entry; total files", extracted.length);
