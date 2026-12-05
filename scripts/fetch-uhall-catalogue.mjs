#!/usr/bin/env node
/**
 * Pull the UMaT course catalogue out of the Uhall Library app's public
 * Firestore data and write it as JSON, with course codes where the published
 * lecture timetables carry them.
 *
 * Two collections are read:
 *
 *   courses_v2  — one document per course, tagged with `compoundKeys` shaped
 *                 <campusId>_<programmeType>_<Programme_Name>_<level>_<semester>_<n>
 *   timetables  — one document per programme/level/semester, holding the
 *                 week's sessions with `courseCode` and `courseName`
 *
 * Titles come from courses_v2 (it lists every course); codes come from the
 * timetable (it only lists scheduled courses, and only for published
 * semesters), so a course can legitimately have no code.
 *
 * Usage:
 *   node scripts/fetch-uhall-catalogue.mjs            # write the JSON
 *   node scripts/fetch-uhall-catalogue.mjs --summary  # counts per programme
 *   node scripts/fetch-uhall-catalogue.mjs --sample "Petroleum Engineering"
 *
 * Output: .ollin-uhall-catalogue.json
 */

import { writeFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SITE = "https://uhall-library.web.app";
const SUMMARY = process.argv.includes("--summary");
const GAPS = process.argv.includes("--gaps");
const SAMPLE_INDEX = process.argv.indexOf("--sample");
const SAMPLE = SAMPLE_INDEX > -1 ? process.argv[SAMPLE_INDEX + 1] : null;

/** UMaT's main campus, as the app names it. */
const CAMPUS = "UMaT-Main_Campus_-_Tarkwa";

// ─── Firestore REST helpers ───────────────────────────────────────────

async function firebaseConfig() {
  const res = await fetch(`${SITE}/__/firebase/init.json`);
  if (!res.ok) throw new Error(`init.json → ${res.status}`);
  return res.json();
}

async function getJson(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url);
      const json = await res.json();
      if (!res.ok) throw new Error(`${res.status} ${JSON.stringify(json).slice(0, 200)}`);
      return json;
    } catch (err) {
      if (attempt >= 5) throw err;
      await new Promise((r) => setTimeout(r, attempt * 1000));
    }
  }
}

async function readCollection(config, name) {
  const base =
    `https://firestore.googleapis.com/v1/projects/${config.projectId}` +
    `/databases/(default)/documents/${name}`;
  const docs = [];
  let pageToken = "";
  for (;;) {
    const url =
      `${base}?pageSize=300&key=${config.apiKey}` +
      (pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : "");
    const json = await getJson(url);
    docs.push(...(json.documents || []));
    pageToken = json.nextPageToken || "";
    if (!pageToken) break;
  }
  return docs;
}

function value(field) {
  if (!field) return null;
  if ("stringValue" in field) return field.stringValue;
  if ("integerValue" in field) return Number(field.integerValue);
  if ("doubleValue" in field) return Number(field.doubleValue);
  if ("booleanValue" in field) return field.booleanValue;
  if ("timestampValue" in field) return field.timestampValue;
  if ("nullValue" in field) return null;
  if ("referenceValue" in field) return field.referenceValue;
  if ("mapValue" in field) return object(field.mapValue.fields);
  if ("arrayValue" in field) return (field.arrayValue.values || []).map(value);
  return null;
}

function object(fields) {
  const out = {};
  for (const [key, field] of Object.entries(fields || {})) out[key] = value(field);
  return out;
}

// ─── Key parsing ──────────────────────────────────────────────────────

const normTitle = (s) =>
  String(s || "")
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]/g, "");

/** Programme → the two/three-letter prefix its course codes carry. */
const PREFIXES = {
  "Chemical Engineering": "CH",
  "Civil Engineering": "CIV",
  "Computer Science and Engineering": "CE",
  "Cyber Security": "CY",
  "Data Science and Analytics": "DS",
  "Economics and Industrial Organisation": "EC",
  "Electrical and Electronic Engineering": "EL",
  "Environmental and Safety Engineering": "ES",
  "Finance and Data Science": "FD",
  "Geological Engineering": "GL",
  "Geomatics Engineering": "GM",
  "Information Systems and Technology": "IS",
  "Land Administration": "LA",
  "Logistics and Transport Management": "LT",
  "Mathematics": "MA",
  "Mathematics and Finance": "MF",
  "Mechanical Engineering": "MC",
  "Minerals Engineering": "MR",
  "Mining Engineering": "MN",
  "Natural Gas": "NG",
  "Petroleum Engineering": "PE",
  "Petroleum Geoscience Engineering": "PG",
  "Petroleum Refinery and Petrochemical Engineering": "RP",
  "Renewable Energy Engineering": "RN",
  "Robotics Engineering and Artificial Intelligence": "RB",
  "Spatial Planning": "SP",
  "Statistical Data Science": "SD",
  "Telecommunication Engineering": "TE",
};

/**
 * Timetable codes carry a semester token and may be shared across programmes:
 * "PE 1A 153" → "PE 153", "NG/PE 159" → "PE 159", "PE/NG/PG 263" → "PE 263".
 */
function normaliseCode(raw, programme) {
  const match = String(raw).trim().match(/^(.*?)\s*(\d{3})$/);
  if (!match) return String(raw).trim();
  const [, head, number] = match;
  const prefix = PREFIXES[programme];
  const groups = head.split("/").map((g) => g.trim()).filter(Boolean);
  const chosen = groups.find((g) => g.toUpperCase() === prefix) || groups[0] || "";
  const letters = chosen
    .split(/\s+/)
    .filter((word) => !/^\d[A-Z]$/i.test(word))
    .join(" ");
  return `${letters} ${number}`.trim();
}

/** "…_bsc_Petroleum_Engineering_200_1_2" → { programme, level, semester } */
function parseCourseKey(key) {
  if (!key.startsWith(CAMPUS)) return null;
  const match = key.match(/_(bsc|diploma|preEng)_(.+)$/);
  if (!match) return null;
  const [, type, body] = match;
  const parts = body.split("_");
  if (parts.length < 4) return null;
  const [level, semester] = parts.slice(-3);
  if (!/^\d+$/.test(level) || !/^\d+$/.test(semester)) return null;
  return { type, programme: parts.slice(0, -3).join(" "), level: Number(level), semester: Number(semester) };
}

/** "…_bsc_Petroleum_Engineering_200_1_2026-2027" → same, plus year */
function parseTimetableId(id) {
  if (!id.startsWith(CAMPUS)) return null;
  const match = id.match(/_(bsc|diploma|preEng)_(.+)_(\d{3})_(\d)_(\d{4}-\d{4})$/);
  if (!match) return null;
  const [, type, programme, level, semester, year] = match;
  return {
    type,
    programme: programme.replace(/_/g, " "),
    level: Number(level),
    semester: Number(semester),
    year,
  };
}

// ─── Collection readers ───────────────────────────────────────────────

/** programme → level → semester → Set(title) */
async function readCourseTitles(config) {
  const docs = await readCollection(config, "courses_v2");
  const catalogue = {};
  for (const doc of docs) {
    const title = String(doc.fields?.title?.stringValue || "").trim();
    if (!title) continue;
    const keys = (doc.fields?.compoundKeys?.arrayValue?.values || []).map(
      (v) => v.stringValue
    );
    for (const key of keys) {
      const parsed = parseCourseKey(key);
      if (!parsed || parsed.type !== "bsc") continue;
      const byLevel = (catalogue[parsed.programme] ??= {});
      const bySemester = (byLevel[parsed.level] ??= {});
      (bySemester[parsed.semester] ??= new Set()).add(title);
    }
  }
  console.log(`• courses_v2: ${docs.length} documents`);
  return catalogue;
}

/** programme → level → semester → { byTitle, all: [{ code, title }] } */
async function readTimetableCodes(config) {
  const docs = await readCollection(config, "timetables");
  const index = {};
  let sessions = 0;

  for (const doc of docs) {
    const id = doc.name.split("/").pop();
    const parsed = parseTimetableId(id);
    if (!parsed || parsed.type !== "bsc") continue;

    const week = object(doc.fields).lectureTimetable?.weekSchedule;
    if (!week) continue;

    for (const day of Object.values(week)) {
      for (const period of ["morningSessions", "afternoonSessions", "eveningSessions"]) {
        for (const session of day?.[period] || []) {
          const title = String(session?.courseName || "").trim();
          const code = normaliseCode(session?.courseCode || "", parsed.programme);
          // A session can carry a code and no course name. The code is real
          // evidence, so it is kept with an empty title instead of dropped.
          if (!code) continue;
          const byLevel = (index[parsed.programme] ??= {});
          const bySemester = (byLevel[parsed.level] ??= {});
          const entry = (bySemester[parsed.semester] ??= { byTitle: new Map(), all: [] });
          if (title && !entry.byTitle.has(normTitle(title)))
            entry.byTitle.set(normTitle(title), { code, title });
          entry.all.push({ code, title });
          sessions += 1;
        }
      }
    }
  }

  console.log(`• timetables: ${docs.length} documents, ${sessions} scheduled sessions`);
  return index;
}

/**
 * Pairs the courses a class is registered for with the timetabled sessions,
 * most reliable evidence first:
 *   1. the same title
 *   2. the same course number in the title ("…473" → CH 473)
 *   3. one title contains the other
 * Anything the timetable schedules but the course list omits is added, and
 * whatever still has no session keeps a null code (it cannot be seeded).
 */
function resolveSemester(titles, entry) {
  const sessions = entry?.all || [];
  const byTitle = entry?.byTitle || new Map();
  const used = new Set();
  const numbered = (code) => String(code).match(/\d{3}/)?.[0] ?? null;

  const out = [...titles].map((title) => {
    const hit = byTitle.get(normTitle(title));
    if (!hit) return { title, code: null };
    used.add(hit.code);
    return { title, code: hit.code };
  });

  for (const item of out.filter((c) => !c.code)) {
    const numbers = item.title.match(/\d{3}/g) || [];
    if (!numbers.length) continue;
    const hit = sessions.find(
      (s) => !used.has(s.code) && numbers.includes(numbered(s.code))
    );
    if (hit) {
      item.code = hit.code;
      used.add(hit.code);
    }
  }

  for (const item of out.filter((c) => !c.code)) {
    const mine = normTitle(item.title);
    if (mine.length < 7) continue;
    const hit = sessions.find((s) => {
      if (used.has(s.code)) return false;
      const theirs = normTitle(s.title);
      return theirs.length > 6 && (theirs.includes(mine) || mine.includes(theirs));
    });
    if (hit) {
      item.code = hit.code;
      used.add(hit.code);
    }
  }

  for (const session of sessions) {
    if (used.has(session.code)) continue;
    // A timetabled code with no course name is still a course: keep the code
    // and leave the title empty, since there is no name to record.
    if (!session.title) {
      out.push({ title: "", code: session.code });
      used.add(session.code);
      continue;
    }
    // Some sessions are labelled with the code itself ("MN 1C 173") instead
    // of a course name: there is a code but no name, so keep the code alone.
    if (
      normTitle(session.title) === normTitle(session.code) ||
      /^[A-Z]{2,4}\s*\d?[A-Z]?\s*\d{3}$/i.test(session.title)
    ) {
      out.push({ title: "", code: session.code });
      used.add(session.code);
      continue;
    }
    out.push({ title: session.title, code: session.code });
    used.add(session.code);
  }

  return out.sort((a, b) => (a.code || a.title).localeCompare(b.code || b.title));
}

// ─── Main ─────────────────────────────────────────────────────────────

async function main() {
  const config = await firebaseConfig();
  const titles = await readCourseTitles(config);
  const codes = await readTimetableCodes(config);

  const catalogue = {};
  let total = 0;
  let withCode = 0;

  for (const programme of Object.keys(titles).sort()) {
    catalogue[programme] = {};
    for (const level of Object.keys(titles[programme]).sort()) {
      catalogue[programme][level] = {};
      for (const semester of Object.keys(titles[programme][level]).sort()) {
        const list = resolveSemester(
          titles[programme][level][semester],
          codes[programme]?.[level]?.[semester]
        );
        catalogue[programme][level][semester] = list;
        total += list.length;
        withCode += list.filter((c) => c.code).length;
      }
    }
  }

  const out = join(ROOT, ".ollin-uhall-catalogue.json");
  writeFileSync(out, JSON.stringify(catalogue, null, 2) + "\n");

  console.log(
    `• ${Object.keys(catalogue).length} programmes, ${total} entries, ${withCode} with a timetable code → ${out}`
  );

  if (SUMMARY) {
    for (const [programme, levels] of Object.entries(catalogue)) {
      const bits = Object.entries(levels).map(([level, semesters]) => {
        const all = Object.values(semesters).flat();
        return `${level}:${all.length}(${all.filter((c) => c.code).length})`;
      });
      console.log(`  ${programme.padEnd(46)} ${bits.join("  ")}`);
    }
  }

  if (GAPS) {
    for (const semester of ["1", "2"]) {
      let missing = 0;
      console.log(`\nSemester ${semester} courses with no timetable code:`);
      for (const [programme, levels] of Object.entries(catalogue)) {
        for (const [level, semesters] of Object.entries(levels)) {
          const uncoded = (semesters[semester] || []).filter((c) => !c.code);
          if (!uncoded.length) continue;
          missing += uncoded.length;
          console.log(`  ${programme} ${level}: ${uncoded.map((c) => c.title).join(" ; ")}`);
        }
      }
      console.log(`  ${missing} total`);
    }
  }

  if (SAMPLE) {
    const levels = catalogue[SAMPLE];
    if (!levels) {
      console.log(`No programme named "${SAMPLE}"`);
    } else {
      for (const [level, semesters] of Object.entries(levels)) {
        for (const [semester, list] of Object.entries(semesters)) {
          console.log(`\n${SAMPLE} — level ${level}, semester ${semester}`);
          for (const { code, title } of list)
            console.log(`  ${(code || "—").padEnd(12)} ${title}`);
        }
      }
    }
  }
}

main().catch((err) => {
  console.error("Fetch failed:", err.message);
  process.exit(1);
});
