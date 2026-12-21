/** Fix audit findings: wrong keys, duplicate/broken questions, figure-only questions held. */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const READ = (n) => JSON.parse(readFileSync(n, "utf8"));
const WRITE = (n, v) => writeFileSync(n, JSON.stringify(v, null, 2));
const qs = READ(".ollin-questions.json");
const stage = READ(".cache/y2s2-extracted.json");
const FM = "pq-local-course-1796081353306-fluidmechanics-2-2-fluid-mechanics-22-q";
const MA = "pq-local-course-1796081353306-mathematicalanalysis-2-2-mathematical-analysis-iii-q";

const byId = (id) => qs.find((q) => q.id === id);
function setAnswer(id, optionText) {
  const q = byId(id);
  if (!q) return console.log("! missing", id);
  const idx = q.options.indexOf(optionText);
  if (idx < 0) return console.log("! option not found", id, optionText, q.options);
  q.correct_answer = String(idx);
  q.answer_key = optionText;
  console.log("fixed key", id.split("-q").pop(), "->", optionText);
}

setAnswer(FM + "137", "0.53 \\ m");
setAnswer(FM + "312", "0.0823 kg / s");
setAnswer(FM + "449", "$0.652\\ kg/m^3$");

const remove = [FM + "311", FM + "446", FM + "437", FM + "225", FM + "391", FM + "436", FM + "453", FM + "454", FM + "486", MA + "115"];
const removedRows = [];
const kept = qs.filter((q) => {
  if (remove.includes(q.id)) { removedRows.push(q); return false; }
  return true;
});

// Hold the matching stage questions so a later save does not re-add them.
const holdRes = [
  [/beaker half-filled with water/i, "Fluid Mechanics"],
  [/In Fig\. Q36 fluid P is water/i, "Fluid Mechanics"],
  [/type of instrument is shown below/i, "Fluid Mechanics"],
  [/elliptical gate covers the end/i, "Fluid Mechanics"],
  [/Water is to be delivered from a reservoir through a pipe/i, "Fluid Mechanics"],
  [/Define analytically the periodic function shown below/i, "Mathematical Analysis"],
];
let held = 0;
for (const [subj, bucket] of Object.entries(stage.courses)) {
  for (const q of bucket.questions || []) {
    if (q.figure?.src) continue;
    if (holdRes.some(([re, s]) => s === subj && re.test(q.question || ""))) {
      if (!q.hold) { q.hold = true; held++; }
    }
  }
}
console.log("stage held:", held);
WRITE(".cache/y2s2-extracted.json", stage);
WRITE(".ollin-questions.json", kept);

// Remove the same rows from Supabase.
function uuidFrom(seed) {
  const hex = createHash("sha1").update(`ollin-past-questions:${seed}`).digest("hex").slice(0, 32);
  const v = hex.slice(0, 12) + "4" + hex.slice(13, 16) + "8" + hex.slice(17, 32);
  return `${v.slice(0, 8)}-${v.slice(8, 12)}-${v.slice(12, 16)}-${v.slice(16, 20)}-${v.slice(20, 32)}`;
}
if (!process.argv.includes("--local-only")) {
  const env = {};
  for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) env[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
  }
  const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
  for (const q of removedRows) {
    const uuid = uuidFrom(q.id);
    let ok = false;
    for (let i = 1; i <= 6; i++) {
      const { error } = await db.from("questions").delete().eq("id", uuid);
      if (!error) { ok = true; break; }
      console.log("retry delete", uuid, error.message);
      await new Promise((r) => setTimeout(r, 2000 * i));
    }
    console.log(ok ? "deleted" : "! delete failed", q.id.split("-q").pop(), uuid);
  }
}
console.log("removed:", removedRows.length, "left:", kept.length);
