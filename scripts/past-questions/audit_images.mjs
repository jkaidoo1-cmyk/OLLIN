// Audit the questions that need a picture.
//
// For every stored question this reports:
//   - does it mention something that must be seen (figure, diagram, graph…)?
//   - does it carry a picture, does the file exist, and is the picture blank?
//
// Run from quizai/: node scripts/past-questions/audit_images.mjs
import sharp from "sharp";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const questions = JSON.parse(readFileSync(join(ROOT, ".ollin-questions.json"), "utf8"));
const quizzes = JSON.parse(readFileSync(join(ROOT, ".ollin-quizzes.json"), "utf8"));
const titleOf = new Map(quizzes.map((q) => [q.id, q.title]));

// Same rule the picture script uses: a figure is named, or a picture word sits
// next to "shown", "below" or "above".
const STRICT =
  /(fig(?:ure)?\.?\s*(?:q\s*)?\d)|(\b(figure|diagram|graph|chart|sketch|circuit|schematic|table)\b[^.]{0,60}?\b(shown|below|above|given|in the)\b)|((shown|below|above)\b[^.]{0,60}?\b(figure|diagram|graph|chart|sketch|circuit|schematic)\b)/i;
// Weaker hints, reported separately: "as shown", "illustrated".
const WEAK = /\b(as shown|shown in|illustrated|below|across)\b/i;

function mentions(q) {
  const text = [q.preamble || "", q.question_text || "", ...(Array.isArray(q.options) ? q.options : [])].join(" ");
  return STRICT.test(text);
}

async function inkShare(path) {
  // Fraction of pixels that are not near-white — a blank scan scores ~0.
  const { data, info } = await sharp(path)
    .greyscale()
    .resize({ width: 400, withoutEnlargement: true })
    .raw()
    .toBuffer({ resolveWithObject: true });
  let dark = 0;
  for (let i = 0; i < data.length; i++) if (data[i] < 210) dark++;
  return dark / (info.width * info.height);
}

// The picture script writes the list of questions that need a picture, so
// both scripts use one rule.
const needIds = (() => {
  try {
    return new Set(JSON.parse(readFileSync(join(ROOT, ".cache", "needs-picture.json"), "utf8")));
  } catch {
    return null;
  }
})();

const need = [];
const have = [];
const broken = [];
const blank = [];
const weakOnly = [];

for (const q of questions) {
  const needs = needIds ? needIds.has(q.id) : mentions(q);
  const figure = q.figure && q.figure.kind === "image" ? q.figure : null;
  if (!needs) {
    if (figure) have.push(q);
    else if (WEAK.test(q.question_text || "")) weakOnly.push(q);
    continue;
  }
  need.push(q);
  if (!figure) continue;
  const file = join(ROOT, "public", figure.src.replace(/^\//, ""));
  if (!existsSync(file)) {
    broken.push({ q, file });
    continue;
  }
  const share = await inkShare(file);
  if (share < 0.005) blank.push({ q, file, share });
  have.push(q);
}

const missing = need.filter((q) => !(q.figure && q.figure.kind === "image"));

console.log("stored questions:", questions.length);
console.log("mention a picture (strict):", need.length);
console.log("  with a picture file:", need.length - missing.length - broken.length);
console.log("  with no picture:", missing.length);
console.log("  file missing:", broken.length);
console.log("  picture looks blank:", blank.length);
console.log("picture but no picture words in the text:", have.length - (need.length - missing.length - broken.length));
console.log("weak hints only (as shown / illustrated):", weakOnly.length);

const byQuiz = (list) => {
  const m = new Map();
  for (const q of list) {
    const t = titleOf.get(q.quiz_id) || q.quiz_id;
    m.set(t, (m.get(t) || 0) + 1);
  }
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
};

console.log("\nno picture, by quiz:");
for (const [t, n] of byQuiz(missing)) console.log(`  ${n}  ${t}`);

if (blank.length) {
  console.log("\nblank pictures:");
  for (const b of blank.slice(0, 10)) console.log(`  ${b.share.toFixed(4)} ${b.file} | ${(b.q.question_text || "").slice(0, 60)}`);
}
if (broken.length) {
  console.log("\nmissing files:");
  for (const b of broken.slice(0, 10)) console.log(`  ${b.file} | ${(b.q.question_text || "").slice(0, 60)}`);
}

writeFileSync(
  join(ROOT, ".cache", "image-audit.json"),
  JSON.stringify(
    {
      need: need.length,
      missing: missing.map((q) => ({ id: q.id, quiz: titleOf.get(q.quiz_id), text: q.question_text })),
      blank: blank.map((b) => ({ file: b.file, share: b.share, id: b.q.id })),
      broken: broken.map((b) => ({ file: b.file, id: b.q.id })),
      weakOnly: weakOnly.map((q) => ({ id: q.id, quiz: titleOf.get(q.quiz_id), text: q.question_text })),
    },
    null,
    1
  )
);
console.log("\nreport: .cache/image-audit.json");
