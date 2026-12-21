import fs from "node:fs";
import path from "node:path";
const s = JSON.parse(fs.readFileSync(".cache/y2s2-extracted.json", "utf8"));
const COURSES = [
  ["Chem.al Pro.s Calc 2", "Chemical Process Calculations II"],
  ["Critical thinking", "Critical Thinking & Integrated Thought"],
  ["Fluid mech", "Fluid Mechanics"],
  ["Mass transfer", "Mass Transfer Processes"],
  ["Maths analysis", "Mathematical Analysis"],
  ["Numerical methods", "Numerical Methods"],
  ["Seperation processes", "Separation Processes"],
];
const SKIP = /(?:^|[\\/])(?:lecture\s*\d|Q&A\s+Engineering_Fluid_Mechanics|.*slides|.*handout)/i;
const TEXT = new Set([".pdf", ".docx", ".doc", ".txt"]);
const IMG = new Set([".jpg", ".jpeg", ".png", ".webp"]);
for (const [folder, sub] of COURSES) {
  const base = path.join(".cache/y2s2/Y2S2", folder);
  const files = [];
  const qdir = path.join(base, "Questions");
  if (fs.existsSync(qdir)) for (const n of fs.readdirSync(qdir).sort()) if (fs.statSync(path.join(qdir, n)).isFile()) files.push(path.join(qdir, n));
  for (const n of fs.readdirSync(base).sort()) {
    const p = path.join(base, n);
    if (fs.statSync(p).isFile() && (TEXT.has(path.extname(n).toLowerCase()) || IMG.has(path.extname(n).toLowerCase()))) files.push(p);
  }
  const pending = files.filter((f) => !SKIP.test(f.replace(/\\/g, "/")) && !s.done[`${sub}|${f}`]);
  console.log("##", sub, "pending", pending.length);
  for (const f of pending) console.log("   ", path.basename(f));
}
