/**
 * Remove source file names (and channel names like AZIBA, SirJOHNSON) from quiz
 * descriptions. Keeps the question count, level, semester and any AI/Part note.
 * Usage: node _clean_descriptions.mjs          (dry run, prints samples)
 *        node _clean_descriptions.mjs --apply  (writes local JSON and Supabase)
 */
import { createClient } from "@supabase/supabase-js";
import fs from "fs";

const apply = process.argv.includes("--apply");

function levelName(n) {
  if (n === "1") return "100";
  if (n === "2") return "200";
  if (n === "3") return "300";
  if (n === "4") return "400";
  return n;
}

export function cleanDescription(d) {
  if (!d) return d;
  let m = d.match(/^(\d+) questions read from (\d+) papers? \(([\s\S]*)\) — (\d+) level, semester ([^.]+)\.([\s\S]*)$/);
  if (m) {
    const [, n, , , level, sem, tail] = m;
    const parts = [`${n} questions — ${levelName(level)} level, semester ${sem.trim()}.`];
    const rest = tail.trim();
    if (rest) parts.push(rest);
    return parts.join(" ");
  }
  m = d.match(/^(\d+) questions extracted from ([\s\S]*) \((\d+) level, semester (\d+)\)\.?$/);
  if (m) {
    return `${m[1]} questions — ${levelName(m[3])} level, semester ${m[4]}.`;
  }
  m = d.match(/^(\d+) questions extracted from ([\s\S]*) \((\d+)\)\.?$/);
  if (m) {
    return `${m[1]} questions.`;
  }
  m = d.match(/^(\d+) questions extracted from ([\s\S]*)\.$/);
  if (m) {
    return `${m[1]} questions.`;
  }
  return d;
}

const env = fs.readFileSync(".env.local", "utf8");
const get = (k) => (env.match(new RegExp("^" + k + "=(.*)$", "m")) || [])[1]?.trim().replace(/^["']|["']$/g, "");
const sb = createClient(get("NEXT_PUBLIC_SUPABASE_URL"), get("SUPABASE_SERVICE_ROLE_KEY") || get("NEXT_PUBLIC_SUPABASE_ANON_KEY"));

// Local file
const localPath = ".ollin-quizzes.json";
const local = JSON.parse(fs.readFileSync(localPath, "utf8"));
let localChanged = 0;
for (const q of local) {
  const next = cleanDescription(q.description);
  if (next !== q.description) {
    if (!apply && localChanged < 8) console.log("LOCAL:", JSON.stringify(q.description.slice(0, 120)), "=>", JSON.stringify(next));
    q.description = next;
    localChanged++;
  }
}
console.log("local changed:", localChanged, "of", local.length);

// Supabase
let from = 0;
const updates = [];
while (true) {
  const { data, error } = await sb.from("quizzes").select("id,description").range(from, from + 999);
  if (error) throw new Error(error.message);
  if (!data.length) break;
  for (const row of data) {
    const next = cleanDescription(row.description);
    if (next !== row.description) updates.push({ id: row.id, description: next });
  }
  from += 1000;
}
console.log("supabase changed:", updates.length);
for (const u of updates.slice(0, 8)) console.log("  SB:", JSON.stringify(u.description));

if (apply) {
  fs.copyFileSync(localPath, ".cache/quizzes.before-clean-descriptions.json");
  fs.writeFileSync(localPath, JSON.stringify(local, null, 2));
  let done = 0;
  for (let i = 0; i < updates.length; i += 50) {
    const chunk = updates.slice(i, i + 50);
    // Group identical descriptions so one update covers many rows.
    const byDesc = new Map();
    for (const u of chunk) {
      if (!byDesc.has(u.description)) byDesc.set(u.description, []);
      byDesc.get(u.description).push(u.id);
    }
    for (const [desc, ids] of byDesc) {
      const { error } = await sb.from("quizzes").update({ description: desc }).in("id", ids);
      if (error) throw new Error(error.message);
      done += ids.length;
    }
  }
  console.log("applied. supabase rows updated:", done);
}
