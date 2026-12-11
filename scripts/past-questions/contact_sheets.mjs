// Build numbered contact sheets of every stored picture, so a person can look
// at all of them quickly. Run from quizai/: node scripts/past-questions/contact_sheets.mjs
import sharp from "sharp";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const OUT = join(ROOT, ".cache", "crop-review");
mkdirSync(OUT, { recursive: true });

const questions = JSON.parse(readFileSync(join(ROOT, ".ollin-questions.json"), "utf8"));
const quizzes = JSON.parse(readFileSync(join(ROOT, ".ollin-quizzes.json"), "utf8"));
const title = new Map(quizzes.map((q) => [q.id, q.title]));
const imgs = questions.filter((q) => q.figure && q.figure.kind === "image");

const CELL_W = 520;
const CELL_H = 390;
const COLS = 3;
const ROWS = 4;
const PER = COLS * ROWS;

const index = [];

for (let start = 0; start < imgs.length; start += PER) {
  const page = imgs.slice(start, start + PER);
  const layers = [];
  for (let k = 0; k < page.length; k++) {
    const q = page[k];
    const number = start + k + 1;
    const file = q.figure.src.replace("/papers/", "");
    index.push({ number, file, quiz: title.get(q.quiz_id), text: q.question_text });
    let cell;
    try {
      cell = await sharp(join(ROOT, "public", "papers", file))
        .flatten({ background: "#ffffff" })
        .resize(CELL_W - 16, CELL_H - 46, { fit: "inside", background: "#ffffff" })
        .toBuffer();
    } catch {
      continue;
    }
    const meta = await sharp(cell).metadata();
    const x = (k % COLS) * CELL_W + Math.round((CELL_W - meta.width) / 2);
    const y = Math.floor(k / COLS) * CELL_H + 30;
    layers.push({ input: cell, left: x, top: y });
    layers.push({
      input: Buffer.from(
        `<svg width="${CELL_W}" height="26"><text x="6" y="19" font-family="Arial" font-size="17" fill="#c00">${number}</text></svg>`
      ),
      left: (k % COLS) * CELL_W,
      top: Math.floor(k / COLS) * CELL_H,
    });
  }
  const sheet = String(start / PER + 1).padStart(2, "0");
  const file = join(OUT, `sheet-${sheet}.jpg`);
  await sharp({
    create: { width: COLS * CELL_W, height: ROWS * CELL_H, channels: 3, background: "#ffffff" },
  })
    .composite(layers)
    .jpeg({ quality: 82 })
    .toFile(file);
  console.log("wrote", file);
}

writeFileSync(join(OUT, "index.json"), JSON.stringify(index, null, 1));
console.log("pictures:", imgs.length);
