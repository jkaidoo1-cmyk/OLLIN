import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { join, extname, basename } from "node:path";
import { createHash } from "node:crypto";
import { extractText } from "./scripts/past-questions/extract.mjs";

const stage = JSON.parse(readFileSync(".cache/y2s2-extracted.json", "utf8"));
const COURSES = [
  { folder: "Chem.al Pro.s Calc 2", subject: "Chemical Process Calculations II" },
  { folder: "Critical thinking", subject: "Critical Thinking & Integrated Thought" },
  { folder: "Fluid mech", subject: "Fluid Mechanics" },
  { folder: "Mass transfer", subject: "Mass Transfer Processes" },
  { folder: "Maths analysis", subject: "Mathematical Analysis" },
  { folder: "Numerical methods", subject: "Numerical Methods" },
  { folder: "Seperation processes", subject: "Separation Processes" },
];
const SKIP_RE = /(?:^|[\\/])(?:lecture\s*\d|Q&A\s+Engineering_Fluid_Mechanics|.*slides|.*handout)/i;
const TEXT_EXT = new Set([".pdf", ".docx", ".doc", ".txt"]);
const IMG_EXT = new Set([".jpg", ".jpeg", ".png", ".webp"]);
function filesFor(folder) {
  const base = join(".cache/y2s2/Y2S2", folder);
  const out = [];
  const qdir = join(base, "Questions");
  if (existsSync(qdir)) for (const name of readdirSync(qdir).sort()) { const p = join(qdir, name); if (statSync(p).isFile()) out.push(p); }
  for (const name of readdirSync(base).sort()) { const p = join(base, name); if (statSync(p).isFile() && (TEXT_EXT.has(extname(name).toLowerCase()) || IMG_EXT.has(extname(name).toLowerCase()))) out.push(p); }
  return out.filter((p) => !SKIP_RE.test(p.replace(/\\/g, "/")));
}
for (const c of COURSES) {
  for (const f of filesFor(c.folder)) {
    const key = `${c.subject}|${f}`;
    if (key in stage.done) continue;
    console.log("PENDING", key);
    const ext = extname(f).toLowerCase();
    if (TEXT_EXT.has(ext)) {
      const { text, pages } = await extractText(f).catch((e) => ({ text: "", pages: 0, err: e.message }));
      const clean = String(text || "").trim();
      console.log("  ext", ext, "pages", pages, "textlen", clean.length);
      if (ext === ".pdf" && clean.replace(/\s/g, "").length < 60) {
        const buf = readFileSync(f);
        const hash = createHash("sha1").update(buf).digest("hex").slice(0, 16);
        console.log("  scan hash", hash, "cached?", existsSync(`.cache/ocrq/${hash}.json`));
      } else {
        const hash = createHash("sha1").update(clean).digest("hex").slice(0, 16);
        const chunks = Math.ceil(clean.length / 3000);
        console.log("  text hash", hash, "est chunks", chunks);
      }
    }
  }
}
