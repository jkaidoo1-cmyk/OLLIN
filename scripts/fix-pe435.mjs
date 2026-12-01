#!/usr/bin/env node
/**
 * One-off fix: PE 435 was entered in place of PE 475 Oil and Gas Project
 * Evaluation. Move every quiz linked to PE 435 onto PE 475, then delete
 * PE 435.
 *
 * quizzes.course_id is `on delete set null`, but saved_quizzes.course_id is
 * `on delete cascade` — so a plain delete would silently drop those rows.
 * Both are moved first.
 *
 * Safe to re-run: once PE 435 is gone it reports nothing to do.
 */

import { readFileSync, writeFileSync, existsSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DRY_RUN = process.argv.includes("--dry-run");

function loadEnv() {
  const envPath = join(ROOT, ".env.local");
  const env = {};
  if (existsSync(envPath)) {
    for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
      const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (m) env[m[1]] = m[2].trim().replace(/^['"]|['"]$/g, "");
    }
  }
  return {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL,
    key: process.env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_ROLE_KEY,
  };
}

const { url, key } = loadEnv();
if (!url || !key) {
  console.error("Missing Supabase credentials in .env.local");
  process.exit(2);
}

async function rest(path, options = {}) {
  const res = await fetch(`${url}/rest/v1${path}`, {
    ...options,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      Prefer: options.prefer || "return=representation",
      ...(options.headers || {}),
    },
  });
  let json = null;
  try {
    json = await res.json();
  } catch {
    /* empty body */
  }
  if (!res.ok) {
    throw new Error(`${options.method || "GET"} ${path} → ${res.status} ${JSON.stringify(json)}`);
  }
  return json;
}

const OLD_CODE = "PE 435";
const NEW_CODE = "PE 475";

const courses = await rest(
  `/courses?select=id,code,name&code=in.(${encodeURIComponent(OLD_CODE)},${encodeURIComponent(NEW_CODE)})`
);
const oldCourse = courses.find((c) => c.code === OLD_CODE);
const newCourse = courses.find((c) => c.code === NEW_CODE);

if (!oldCourse) {
  console.log(`${OLD_CODE} is not in the database — nothing to move.`);
  process.exit(0);
}
if (!newCourse) {
  console.error(`${NEW_CODE} not found — refusing to delete ${OLD_CODE} without a target.`);
  process.exit(1);
}

console.log(`${OLD_CODE} ${oldCourse.id} → ${NEW_CODE} ${newCourse.id}\n`);

const quizzes = await rest(
  `/quizzes?select=id,title,share_code&course_id=eq.${oldCourse.id}`
);
const saved = await rest(
  `/saved_quizzes?select=id,quiz_id&course_id=eq.${oldCourse.id}`
);

console.log(`quizzes on ${OLD_CODE}: ${quizzes.length}`);
for (const q of quizzes) console.log(`  ${q.share_code}  ${q.title}`);
console.log(`saved_quizzes rows on ${OLD_CODE}: ${saved.length}\n`);

if (DRY_RUN) {
  console.log("Dry run — nothing changed.");
  process.exit(0);
}

if (quizzes.length) {
  await rest(`/quizzes?course_id=eq.${oldCourse.id}`, {
    method: "PATCH",
    body: JSON.stringify({ course_id: newCourse.id }),
  });
}

if (saved.length) {
  const already = await rest(
    `/saved_quizzes?select=quiz_id&course_id=eq.${newCourse.id}`
  );
  const present = new Set(already.map((r) => r.quiz_id));
  const missing = saved.filter((r) => !present.has(r.quiz_id));
  if (missing.length) {
    await rest("/saved_quizzes", {
      method: "POST",
      prefer: "return=minimal,resolution=ignore-duplicates",
      body: JSON.stringify(
        missing.map((r) => ({ quiz_id: r.quiz_id, course_id: newCourse.id }))
      ),
    });
  }
  await rest(`/saved_quizzes?course_id=eq.${oldCourse.id}`, { method: "DELETE" });
  console.log(`moved ${saved.length} saved_quizzes row(s) (${missing.length} newly linked)`);
}

await rest(`/courses?id=eq.${oldCourse.id}`, { method: "DELETE" });

const left = await rest(`/quizzes?select=id&course_id=eq.${oldCourse.id}`);
const moved = await rest(`/quizzes?select=id,title&course_id=eq.${newCourse.id}`);
const gone = await rest(`/courses?select=id&id=eq.${oldCourse.id}`);
const stillSaved = await rest(`/saved_quizzes?select=id&course_id=eq.${oldCourse.id}`);

console.log(`\n${OLD_CODE} rows left: ${gone.length}`);
console.log(`quizzes still pointing at it: ${left.length}`);
console.log(`saved_quizzes still pointing at it: ${stillSaved.length}`);
console.log(`${NEW_CODE} now has ${moved.length} quiz(zes).`);
for (const q of moved) console.log(`  ${q.title}`);
if (gone.length || left.length || stillSaved.length) process.exit(1);

// ─── Local stores (only if a local PE 435 row ever existed) ───────────
const localCoursesPath = join(ROOT, ".ollin-courses.json");
const localSavedPath = join(ROOT, ".ollin-saved-quizzes.json");
const localQuizzesPath = join(ROOT, ".ollin-quizzes.json");
const readJson = (p, fallback) => {
  try {
    return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : fallback;
  } catch {
    return fallback;
  }
};
const localCourses = readJson(localCoursesPath, []);
const localOld = localCourses.find((c) => String(c.code).toUpperCase() === OLD_CODE);
const localNew = localCourses.find((c) => String(c.code).toUpperCase() === NEW_CODE);
if (localOld && localNew) {
  for (const file of [localQuizzesPath, localSavedPath]) {
    const rows = readJson(file, []);
    let n = 0;
    for (const row of rows) {
      if (row.course_id === localOld.id) {
        row.course_id = localNew.id;
        n += 1;
      }
    }
    if (n) writeFileSync(file, JSON.stringify(rows, null, 2) + "\n");
    console.log(`${file.split(/[\\/]/).pop()}: ${n} row(s) moved`);
  }
  writeFileSync(
    localCoursesPath,
    JSON.stringify(localCourses.filter((c) => c.id !== localOld.id), null, 2) + "\n"
  );
  console.log("removed the local PE 435 row");
} else {
  console.log("local file: no PE 435 row, nothing to move");
}
