#!/usr/bin/env node
/**
 * Seed the petroleum / natural gas course catalogue.
 *
 * Mirrors scripts/seed-umat.mjs: idempotent by course code, writes Supabase
 * first (which is what the app reads when a database is configured) and then
 * .ollin-courses.json, which is what local mode reads. Re-running updates rows
 * in place, so adding a course below and running again never duplicates one.
 *
 * Year 1 is the same everywhere: every BSc programme takes Basic French I
 * (141), Communication Skills I (157) and Introduction to Computing (159);
 * engineering programmes also take Applied Electricity (151), Technical
 * Drawing (155) and Basic Mechanics (167). The two-letter prefix is what
 * separates one programme's copy from another's — MN 157 belongs to Mining,
 * PE 157 to Petroleum — so the numbers match across programmes but the rows
 * are independent.
 *
 * Courses are grouped by class, and the class fixes the year:
 * PE1 / NG1 → year 1, PE2 / NG2 → year 2, PE3 / NG3 → year 3, PE4 / NG4 → year 4.
 *
 * Usage:
 *   node scripts/seed-courses.mjs --list           # show what is stored now
 *   node scripts/seed-courses.mjs --dry-run        # report what would change
 *   node scripts/seed-courses.mjs --semester 2     # only one semester
 *   node scripts/seed-courses.mjs                  # write Supabase + local file
 *
 * Credentials come from .env.local (NEXT_PUBLIC_SUPABASE_URL,
 * SUPABASE_SERVICE_ROLE_KEY); process env wins.
 */

import { readFileSync, writeFileSync, existsSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DRY_RUN = process.argv.includes("--dry-run");
const LIST_ONLY = process.argv.includes("--list");

/** Programme code → the two-letter prefix its course codes carry. */
const PREFIXES = {
  "BSC-CHE": "CH",
  "BSC-CIV": "CIV",
  "BSC-CSE": "CE",
  "BSC-CYS": "CY",
  "BSC-DSA": "DS",
  "BSC-EEE": "EL",
  "BSC-EIO": "EC",
  "BSC-ESE": "ES",
  "BSC-FDS": "FD",
  "BSC-GEO": "GL",
  "BSC-GMT": "GM",
  "BSC-IST": "IS",
  "BSC-LAIS": "LA",
  "BSC-LTM": "LT",
  "BSC-MEC": "MC",
  "BSC-MIN": "MN",
  "BSC-MRL": "MR",
  "BSC-MTH": "MA",
  "BSC-MTF": "MF",
  "BSC-NGE": "NG",
  "BSC-PET": "PE",
  "BSC-PGE": "PG",
  "BSC-PRP": "RP",
  "BSC-RAI": "RB",
  "BSC-REN": "RN",
  "BSC-SDS": "SD",
  "BSC-SPL": "SP",
  "BSC-SPV": "PV",
  "BSC-TEL": "TE",
};

/** Not undergraduate degrees — removed from the catalogue entirely. */
const REMOVED_PROGRAMMES = ["BSC-EEE-TUP", "BSC-MEC-TUP"];

/** Prefixes changed after the first seed: [programme, from, to]. Order matters. */
const CODE_RENAMES = [
  ["BSC-CIV", "CE", "CIV"], // Civil releases CE
  ["BSC-CSE", "CS", "CE"], // …so Computer Science can take it
  ["BSC-IST", "IT", "IS"],
  // Generated year-1 codes used to spell the programme out; the timetables
  // use the real short prefix, so fold the old rows into the real ones.
  ["BSC-CHE", "CHE", "CH"],
  ["BSC-EEE", "EE", "EL"],
  ["BSC-MEC", "ME", "MC"],
  ["BSC-PRP", "PR", "RP"],
  ["BSC-REN", "RE", "RN"],
  ["BSC-SDS", "ST", "SD"],
  ["BSC-SPL", "PL", "SP"],
  ["BSC-SPV", "SP", "PV"],
];

/** Engineering programmes take the three extra year-1 courses. */
const ENGINEERING = new Set([
  "BSC-CHE",
  "BSC-CIV",
  "BSC-CSE",
  "BSC-EEE",
  "BSC-ESE",
  "BSC-GEO",
  "BSC-GMT",
  "BSC-MEC",
  "BSC-MIN",
  "BSC-MRL",
  "BSC-NGE",
  "BSC-PET",
  "BSC-PGE",
  "BSC-PRP",
  "BSC-RAI",
  "BSC-REN",
  "BSC-SPV",
  "BSC-TEL",
]);

/** Year 1 for every BSc programme: [number, name]. */
const YEAR1_ALL = [
  ["141", "Basic French I"],
  ["157", "Communication Skills I"],
  ["159", "Introduction to Computing"],
];

/** Year 1 for engineering programmes only: [number, name]. */
const YEAR1_ENGINEERING = [
  ["151", "Applied Electricity"],
  ["155", "Technical Drawing"],
  ["167", "Basic Mechanics"],
];

/**
 * The Uhall app names programmes in longhand; this maps those names onto ours.
 * Four of our programmes are not in the app (Civil, Data Science, Mathematics
 * and Finance, Solar), so they are only covered by the rows above.
 */
const UHALL_PROGRAMMES = {
  "Chemical Engineering": "BSC-CHE",
  "Computer Science and Engineering": "BSC-CSE",
  "Cyber Security": "BSC-CYS",
  "Economics and Industrial Organisation": "BSC-EIO",
  "Electrical and Electronic Engineering": "BSC-EEE",
  "Environmental and Safety Engineering": "BSC-ESE",
  "Finance and Data Science": "BSC-FDS",
  "Geological Engineering": "BSC-GEO",
  "Geomatics Engineering": "BSC-GMT",
  "Information Systems and Technology": "BSC-IST",
  "Land Administration": "BSC-LAIS",
  "Logistics and Transport Management": "BSC-LTM",
  "Mathematics": "BSC-MTH",
  "Mechanical Engineering": "BSC-MEC",
  "Minerals Engineering": "BSC-MRL",
  "Mining Engineering": "BSC-MIN",
  "Natural Gas": "BSC-NGE",
  "Petroleum Engineering": "BSC-PET",
  "Petroleum Geoscience Engineering": "BSC-PGE",
  "Petroleum Refinery and Petrochemical Engineering": "BSC-PRP",
  "Renewable Energy Engineering": "BSC-REN",
  "Robotics Engineering and Artificial Intelligence": "BSC-RAI",
  "Spatial Planning": "BSC-SPL",
  "Statistical Data Science": "BSC-SDS",
  "Telecommunication Engineering": "BSC-TEL",
};

/**
 * Rows harvested from the Uhall app (scripts/fetch-uhall-catalogue.mjs).
 * Titles come from its course list, codes from its published lecture
 * timetables — and only the first semester's timetable is published, so a
 * second-semester course arrives with a name and no code.
 */
function readHarvestedCourses() {
  const file = join(ROOT, ".ollin-uhall-catalogue.json");
  if (!existsSync(file)) return [];
  let catalogue;
  try {
    catalogue = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return [];
  }

  const rows = [];
  for (const [name, levels] of Object.entries(catalogue || {})) {
    const programme = UHALL_PROGRAMMES[name];
    if (!programme) continue;
    for (const [level, semesters] of Object.entries(levels || {})) {
      const year = Math.round(Number(level) / 100);
      if (!(year >= 1 && year <= 4)) continue;
      for (const [semester, list] of Object.entries(semesters || {})) {
        const term = Number(semester);
        if (term !== 1 && term !== 2) continue;
        for (const course of list || []) {
          const code = String(course?.code || "").trim();
          const title = String(course?.title || "")
            .replace(/\s+/g, " ")
            .trim();
          // A course without a published code is kept by name alone, and a
          // timetabled code with no course name is kept by code alone.
          if (!title && !code) continue;
          rows.push({
            programme,
            code: code || null,
            name: title || code,
            year,
            semester: term,
          });
        }
      }
    }
  }
  return rows;
}

/** [programme, code, name, year] — everything that is not a shared year-1 course. */
const COURSES_EXPLICIT = [
  // ── Programmes' own year-1 courses ──────────────────────────────────
  ["BSC-PET", "PE 153", "Linear Algebra & Trigonometry", 1],
  ["BSC-PET", "PE 161", "Physical and Structural Geology", 1],
  ["BSC-NGE", "NG 161", "Physical and Structural Geology", 1],

  // ── PE2 (year 2) ────────────────────────────────────────────────────
  ["BSC-PET", "PE 251", "General Psychology", 2],
  ["BSC-PET", "PE 255", "Mathematical Methods", 2],
  ["BSC-PET", "PE 257", "Organic Chemistry", 2],
  ["BSC-PET", "PE 261", "Principles of Surveying", 2],
  ["BSC-PET", "PE 263", "Chemical Thermodynamics", 2],
  ["BSC-PET", "PE 269", "Properties of Reservoir Rocks and Fluids", 2],
  ["BSC-PET", "PE 271", "Oil and Gas Exploration", 2],
  ["BSC-PET", "PE 273", "Drilling Operations and Equipment", 2],

  // ── PE3 (year 3) ────────────────────────────────────────────────────
  ["BSC-PET", "PE 351", "Computer Programming", 3],
  ["BSC-PET", "PE 361", "Probability and Statistics", 3],
  ["BSC-PET", "PE 363", "Well Logging", 3],
  ["BSC-PET", "PE 371", "Petroleum Engineering Laboratory Practices", 3],
  ["BSC-PET", "PE 373", "Reservoir Engineering II", 3],
  ["BSC-PET", "PE 375", "Production Operations and Equipment", 3],
  ["BSC-PET", "PE 377", "Drilling Engineering II", 3],

  // ── PE4 (year 4) ────────────────────────────────────────────────────
  ["BSC-PET", "PE 451", "Project Work I", 4],
  ["BSC-PET", "PE 455", "Principles of Artificial Intelligence", 4],
  ["BSC-PET", "PE 459", "Operations Research", 4],
  ["BSC-PET", "PE 467", "Instrumentation and Control", 4],
  ["BSC-PET", "PE 471", "Principles of Refining and Petrochemical Engineering", 4],
  ["BSC-PET", "PE 473", "Enhanced Oil Recovery Techniques", 4],
  ["BSC-PET", "PE 475", "Oil and Gas Project Evaluation", 4],

  // ── NG3 (year 3) ────────────────────────────────────────────────────
  ["BSC-NGE", "NG 351", "Computer Programming", 3],
  ["BSC-NGE", "NG 361", "Probability and Statistics", 3],
  ["BSC-NGE", "NG 363", "Well Logging", 3],
  ["BSC-NGE", "NG 371", "Natural Gas Processing", 3],
  ["BSC-NGE", "NG 373", "Gas Reservoir Engineering", 3],
  ["BSC-NGE", "NG 375", "Production Operations and Equipment", 3],
  ["BSC-NGE", "NG 377", "Drilling Engineering II", 3],
  ["BSC-NGE", "NG 379", "Petroleum Refining Technology", 3],

  // ── NG4 (year 4) ────────────────────────────────────────────────────
  ["BSC-NGE", "NG 451", "Project Work I", 4],
  ["BSC-NGE", "NG 455", "Principles of Artificial Intelligence", 4],
  ["BSC-NGE", "NG 459", "Operation Research", 4],
  ["BSC-NGE", "NG 467", "Instrumentation and Control", 4],
  ["BSC-NGE", "NG 471", "Natural Gas Utilisation and Marketing", 4],
  ["BSC-NGE", "NG 473", "Natural Gas Synthesis", 4],
  ["BSC-NGE", "NG 475", "Oil and Gas Project Evaluation", 4],
].map(([programme, code, name, year]) => ({ programme, code, name, year, semester: 1 }));

/** Shared year-1 courses generated per programme, then the explicit rows. */
const CURATED_COURSES = [
  ...Object.entries(PREFIXES).flatMap(([programme, prefix]) => {
    const shared = ENGINEERING.has(programme)
      ? [...YEAR1_ALL, ...YEAR1_ENGINEERING]
      : YEAR1_ALL;
    return shared.map(([number, name]) => ({
      programme,
      code: `${prefix} ${number}`,
      name,
      year: 1,
      semester: 1,
    }));
  }),
  ...COURSES_EXPLICIT,
];

/** "PE 471" and "pe-471" are the same course; the curated name wins. */
const courseKey = (programme, code) =>
  `${programme}|${String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, "")}`;

/** A course is identified by its name within its class when it has no code. */
const titleKey = (course) =>
  `${course.programme}|${course.year}|${course.semester}|${normTitle(course.name)}`;

/** Same course, same class, either semester — used to spot a duplicate. */
const nameKey = (course) =>
  `${course.programme}|${course.year}|${normTitle(course.name)}`;

let HARVESTED_DROPPED = 0;

const HARVESTED_COURSES = (() => {
  const seen = new Set(CURATED_COURSES.map((c) => courseKey(c.programme, c.code)));
  const seenTitles = new Set(CURATED_COURSES.map(titleKey));
  // A course taught in both semesters is listed by the app twice; the coded
  // copy is the course, so the other semester's bare name is not a new row.
  const codedNames = new Set(CURATED_COURSES.filter((c) => c.code).map(nameKey));
  // Keyed by course code alone — it is globally unique, and a curated row
  // always owns its code, so a harvested duplicate is never seeded.
  const owners = new Map(CURATED_COURSES.map((c) => [normCode(c.code), c.programme]));
  const harvested = new Map();

  for (const course of readHarvestedCourses()) {
    // No published code: the name alone carries the course.
    if (!course.code) {
      const key = titleKey(course);
      if (seenTitles.has(key)) continue;
      if (codedNames.has(nameKey(course))) {
        HARVESTED_DROPPED += 1;
        continue;
      }
      seenTitles.add(key);
      harvested.set(`T:${key}`, course);
      continue;
    }

    const key = courseKey(course.programme, course.code);
    if (seen.has(key)) continue;
    seen.add(key);
    seenTitles.add(titleKey(course));
    codedNames.add(nameKey(course));
    const code = normCode(course.code);

    // Some courses are shared by two programmes under one code (CH 271 is
    // taught to Chemical and to Refinery students) and courses.code is
    // globally unique, so a single programme has to own the row: prefer the
    // one the code's letters name, otherwise keep the first. A different
    // prefix is a different course (PE 263 vs NG 263), so those never clash.
    const owner = owners.get(code);
    if (!owner) {
      owners.set(code, course.programme);
      harvested.set(code, course);
      continue;
    }
    const letters = String(course.code).split(/\s+/)[0].toUpperCase();
    if (PREFIXES[owner] !== letters && PREFIXES[course.programme] === letters) {
      owners.set(code, course.programme);
      harvested.set(code, course);
    }
    HARVESTED_DROPPED += 1;
  }
  return [...harvested.values()];
})();

/** `--semester 1|2` limits a run to a single semester. */
const SEMESTER_FILTER = (() => {
  const index = process.argv.indexOf("--semester");
  if (index < 0) return null;
  const value = Number(process.argv[index + 1]);
  return value === 1 || value === 2 ? value : null;
})();

const ALL_COURSES = [...CURATED_COURSES, ...HARVESTED_COURSES];
const COURSES = SEMESTER_FILTER
  ? ALL_COURSES.filter((c) => c.semester === SEMESTER_FILTER)
  : ALL_COURSES;

const PROGRAMME_CODES = Object.keys(PREFIXES);

// ─── Credentials ──────────────────────────────────────────────────────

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

async function rest(path, options = {}) {
  let lastError = null;
  for (let attempt = 1; attempt <= 6; attempt++) {
    try {
      const res = await fetch(`${url}/rest/v1${path}`, {
        ...options,
        headers: {
          apikey: key,
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
          Prefer: "return=representation",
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
        throw new Error(
          `${options.method || "GET"} ${path} → ${res.status} ${JSON.stringify(json).slice(0, 300)}`
        );
      }
      return json;
    } catch (err) {
      lastError = err;
      const transient =
        err instanceof TypeError || /fetch failed|network/i.test(err?.message || "");
      if (!transient || attempt === 6) break;
      await new Promise((r) => setTimeout(r, attempt * 1000));
    }
  }
  throw lastError;
}

/** "PE 471", "pe471", " PE-471 " all compare equal. (Hoisted: used at load.) */
function normCode(v) {
  return String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** "Introduction to Computing" and "introduction to computing." compare equal. */
function normTitle(v) {
  return String(v || "")
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]/g, "");
}

/** Identity of a stored row: its code, or its name when it has none. */
const storedKey = (row) =>
  row.code
    ? `C:${normCode(row.code)}`
    : `T:${normTitle(row.name)}|${row.year ?? ""}|${row.semester ?? ""}`;

/**
 * The stored row this course already is, if any: its code, its name in that
 * semester, or — for rows written before the semester column existed — its
 * bare name. A bare row can be claimed by either semester, but only once: the
 * caller swaps it to its new key so the other semester writes its own row.
 */
function findStored(current, course) {
  const direct = current.get(storedKey(course));
  if (direct) return direct;
  const tagged = current.get(
    `T:${normTitle(course.name)}|${course.year}|${course.semester ?? ""}`
  );
  if (tagged) return tagged;
  return current.get(`T:${normTitle(course.name)}|${course.year}|`);
}

function readJson(name) {
  const p = join(ROOT, name);
  if (!existsSync(p)) return [];
  try {
    const parsed = JSON.parse(readFileSync(p, "utf8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

// ─── Supabase ─────────────────────────────────────────────────────────

/** False until supabase/courses-code-optional.sql has added the column. */
let HAS_SEMESTER_COLUMN = false;

/**
 * The semester column arrives with the migration. Until it has run, naming it
 * fails every write, so ask the database whether it exists first.
 */
async function detectSemesterColumn() {
  try {
    await rest("/courses?select=id,semester&limit=1");
    HAS_SEMESTER_COLUMN = true;
  } catch (err) {
    if (!/42703|PGRST204/.test(err.message)) throw err;
    console.log(
      "• courses.semester does not exist yet — run supabase/courses-code-optional.sql" +
        " once in the SQL editor, then seed again to record each course's semester."
    );
  }
}

/** The row as the database stores it; semester only once the column exists. */
function coursePayload(course, programId) {
  return {
    ...(course.code ? { code: course.code } : {}),
    name: course.name,
    year: course.year,
    ...(HAS_SEMESTER_COLUMN ? { semester: course.semester } : {}),
    program_id: programId,
  };
}

async function seedSupabase() {
  if (!url || !key) {
    console.log("• Supabase not configured in .env.local — skipping the database.");
    return;
  }

  const programmes = await rest(
    `/programs?select=id,code&code=in.(${PROGRAMME_CODES.join(",")})`
  );
  const byCode = new Map(programmes.map((p) => [p.code, p]));
  const missing = PROGRAMME_CODES.filter((c) => !byCode.has(c));
  if (missing.length) {
    console.log(`• No programme with code ${missing.join(", ")} — skipping those.`);
  }

  await detectSemesterColumn();

  if (LIST_ONLY) {
    const stored = await rest(
      `/courses?select=code,name,year,program_id&program_id=in.(${programmes
        .map((p) => p.id)
        .join(",")})&order=code`
    );
    for (const code of PROGRAMME_CODES) {
      const programme = byCode.get(code);
      if (!programme) continue;
      const rows = stored.filter((c) => c.program_id === programme.id);
      console.log(`\n${code} — ${PREFIXES[code]} (${rows.length} courses):`);
      for (const c of rows) {
        console.log(`  ${String(c.code || "—").padEnd(9)} year ${c.year ?? "-"}  ${c.name}`);
      }
    }
    return;
  }

  let inserted = 0;
  let updated = 0;
  let unchanged = 0;
  let blocked = 0;
  const failed = [];

  for (const code of PROGRAMME_CODES) {
    const programme = byCode.get(code);
    if (!programme) continue;

    const existing = await rest(
      `/courses?select=id,code,name,year,program_id${HAS_SEMESTER_COLUMN ? ",semester" : ""}` +
        `&program_id=eq.${programme.id}`
    );
    const current = new Map(existing.map((c) => [storedKey(c), c]));
    const courses = COURSES.filter((c) => c.programme === code);

    for (const course of courses) {
      const match = findStored(current, course);
      const payload = coursePayload(course, programme.id);

      if (match) {
        const same =
          match.name === payload.name &&
          match.year === payload.year &&
          (match.code || null) === (course.code || null) &&
          (!HAS_SEMESTER_COLUMN || (match.semester ?? null) === (course.semester ?? null));
        if (same) {
          unchanged += 1;
          continue;
        }
        const previousKey = storedKey(match);
        try {
          if (!DRY_RUN) {
            await rest(`/courses?id=eq.${match.id}`, {
              method: "PATCH",
              body: JSON.stringify(payload),
            });
          }
          // The row now answers to its new key, so the other semester cannot
          // claim it as well and write a second copy.
          current.delete(previousKey);
          current.set(storedKey({ ...match, ...payload }), { ...match, ...payload });
          console.log(`  ~ ${match.code}  ${match.name} → ${payload.name} (year ${payload.year})`);
          updated += 1;
        } catch (err) {
          failed.push({ course, id: match.id, message: err.message });
        }
      } else {
        try {
          if (!DRY_RUN) {
            await rest("/courses", {
              method: "POST",
              body: JSON.stringify(payload),
            });
          }
          inserted += 1;
        } catch (err) {
          // The database still declares courses.code NOT NULL: a course that
          // only has a name cannot be stored until the migration is applied.
          if (/23502/.test(err.message)) {
            blocked += 1;
            continue;
          }
          // The code can already belong to another programme (an earlier run
          // seeded it before shared codes were resolved): move that row over.
          if (course.code && /\b409\b|23505/.test(err.message)) {
            const [row] = await rest(
              `/courses?select=id&code=eq.${encodeURIComponent(course.code)}`
            );
            if (row) {
              if (!DRY_RUN) {
                await rest(`/courses?id=eq.${row.id}`, {
                  method: "PATCH",
                  body: JSON.stringify(payload),
                });
              }
              console.log(`  ↔ ${course.code}  moved to ${code}`);
              updated += 1;
              continue;
            }
          }
          failed.push({ course, id: null, message: err.message });
        }
      }
      await new Promise((r) => setTimeout(r, 40));
    }
  }

  if (failed.length && !DRY_RUN) {
    console.log(`  … retrying ${failed.length} row(s) the connection dropped`);
    await new Promise((r) => setTimeout(r, 3000));
    for (const item of failed) {
      const programme = byCode.get(item.course.programme);
      const payload = coursePayload(item.course, programme.id);
      try {
        if (item.id) {
          await rest(`/courses?id=eq.${item.id}`, {
            method: "PATCH",
            body: JSON.stringify(payload),
          });
          updated += 1;
        } else {
          await rest("/courses", { method: "POST", body: JSON.stringify(payload) });
          inserted += 1;
        }
      } catch (err) {
        if (/23502/.test(err.message)) blocked += 1;
        else console.log(`  ✗ ${item.course.code || item.course.name}: ${err.message}`);
      }
      await new Promise((r) => setTimeout(r, 150));
    }
  }

  console.log(
    `• Supabase: ${inserted} inserted, ${updated} updated, ${unchanged} already current${DRY_RUN ? " (dry run)" : ""}.`
  );
  if (blocked) {
    console.log(
      `  ! ${blocked} name-only course(s) could not be stored: courses.code is still NOT NULL.` +
        ` Run supabase/courses-code-optional.sql once in the SQL editor, then seed again.`
    );
  }
}

// ─── Local-mode store ─────────────────────────────────────────────────

function seedLocalFile() {
  if (LIST_ONLY) return;
  const courses = readJson(".ollin-courses.json");
  const localProgrammes = readJson(".ollin-programs.json");
  const localId = new Map(localProgrammes.map((p) => [p.code, p.id]));

  let added = 0;
  let touched = 0;
  const unknown = [];

  for (const code of PROGRAMME_CODES) {
    const programmeId = localId.get(code);
    if (!programmeId) {
      unknown.push(code);
      continue;
    }

    const current = new Map(
      courses
        .filter((c) => c.program_id === programmeId)
        .map((c) => [storedKey(c), c])
    );

    for (const course of COURSES.filter((c) => c.programme === code)) {
      const match = findStored(current, course);
      if (match) {
        const previousKey = storedKey(match);
        const sameCode = (match.code || null) === (course.code || null);
        const sameSemester = (match.semester ?? null) === (course.semester ?? null);
        if (
          match.name === course.name &&
          match.year === course.year &&
          sameCode &&
          sameSemester
        )
          continue;
        match.name = course.name;
        match.year = course.year;
        match.semester = course.semester;
        if (course.code) match.code = course.code;
        match.updated_at = new Date().toISOString();
        current.delete(previousKey);
        current.set(storedKey(match), match);
        touched += 1;
        continue;
      }
      const slug = String(course.code || course.name)
        .replace(/\s+/g, "")
        .toLowerCase();
      const row = {
        id: `local-course-${Date.now()}-${slug}`,
        code: course.code || null,
        name: course.name,
        description: null,
        department: null,
        program_id: programmeId,
        year: course.year,
        semester: course.semester,
        created_by: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      courses.push(row);
      current.set(storedKey(row), row);
      added += 1;
    }
  }

  // A course code belongs to one programme, so drop local rows that another
  // programme now owns (left over from before shared codes were resolved).
  const ownerOf = new Map();
  for (const course of COURSES) {
    if (!course.code) continue;
    const code = normCode(course.code);
    if (!ownerOf.has(code)) ownerOf.set(code, course.programme);
  }
  const programmeOfId = new Map([...localId].map(([code, id]) => [id, code]));
  const before = courses.length;
  const kept = courses.filter((row) => {
    if (!row.code) return true;
    const owner = ownerOf.get(normCode(row.code));
    if (!owner) return true;
    const programme = programmeOfId.get(row.program_id);
    return !programme || programme === owner;
  });
  if (kept.length !== before) {
    courses.length = 0;
    courses.push(...kept);
    console.log(`• Local file: ${before - kept.length} duplicate code(s) dropped`);
  }

  if (!DRY_RUN) writeFileSync(join(ROOT, ".ollin-courses.json"), JSON.stringify(courses, null, 2) + "\n");

  if (unknown.length) {
    console.log(`• Local file: no programme for ${unknown.join(", ")} — skipped.`);
  }
  console.log(
    `• Local file: ${added} added, ${touched} updated, ${courses.length} rows in total${DRY_RUN ? " (dry run)" : ""}.`
  );
}

// ─── Removals and prefix renames ──────────────────────────────────────

/** Drops programmes that are not undergraduate degrees, with their courses. */
async function removeLegacyProgrammes() {
  const localProgrammes = readJson(".ollin-programs.json");
  const localCourses = readJson(".ollin-courses.json");
  const doomed = new Set(
    localProgrammes.filter((p) => REMOVED_PROGRAMMES.includes(p.code)).map((p) => p.id)
  );
  const keptProgrammes = localProgrammes.filter((p) => !doomed.has(p.id));
  const keptCourses = localCourses.filter((c) => !doomed.has(c.program_id));

  if (url && key) {
    const rows = await rest(
      `/programs?select=id,code,name&code=in.(${REMOVED_PROGRAMMES.join(",")})`
    );
    for (const programme of rows) {
      const courses = await rest(`/courses?select=id&program_id=eq.${programme.id}`);
      if (!DRY_RUN) {
        // Profiles may point at it; clear the link before the row disappears.
        await rest(`/profiles?program_id=eq.${programme.id}`, {
          method: "PATCH",
          body: JSON.stringify({ program_id: null }),
        });
        await rest(`/courses?program_id=eq.${programme.id}`, { method: "DELETE" });
        await rest(`/programs?id=eq.${programme.id}`, { method: "DELETE" });
      }
      console.log(
        `  − ${programme.code} (${courses.length} course${courses.length === 1 ? "" : "s"})${DRY_RUN ? " (dry run)" : " removed"}`
      );
    }
  } else {
    console.log("• Supabase not configured — removing from the local file only.");
  }

  if (!DRY_RUN) {
    if (keptProgrammes.length !== localProgrammes.length) {
      writeFileSync(join(ROOT, ".ollin-programs.json"), JSON.stringify(keptProgrammes, null, 2) + "\n");
    }
    if (keptCourses.length !== localCourses.length) {
      writeFileSync(join(ROOT, ".ollin-courses.json"), JSON.stringify(keptCourses, null, 2) + "\n");
    }
  }
}

/** Moves already-seeded rows from an old prefix to its current one. */
async function renameLegacyCodes() {
  const localProgrammes = readJson(".ollin-programs.json");
  const localCourses = readJson(".ollin-courses.json");
  let localRenamed = 0;

  for (const [programmeCode, from, to] of CODE_RENAMES) {
    const localId = localProgrammes.find((p) => p.code === programmeCode)?.id;
    if (localId) {
      const mine = localCourses.filter((c) => c.program_id === localId);
      const codes = new Set(mine.map((c) => normCode(c.code)));
      for (const course of mine) {
        if (!new RegExp(`^${from}\\s*\\d`, "i").test(String(course.code || ""))) continue;
        const code = String(course.code).replace(new RegExp(`^${from}`, "i"), to);
        // The real code is already there: this row is its old-shell duplicate.
        if (codes.has(normCode(code))) {
          const idx = localCourses.indexOf(course);
          if (idx >= 0) localCourses.splice(idx, 1);
          localRenamed += 1;
          continue;
        }
        codes.delete(normCode(course.code));
        course.code = code;
        codes.add(normCode(code));
        course.updated_at = new Date().toISOString();
        localRenamed += 1;
      }
    }

    if (!url || !key) continue;
    const found = await rest(`/programs?select=id&code=eq.${programmeCode}`);
    const programme = found[0];
    if (!programme) continue;

    const rows = await rest(`/courses?select=id,code&program_id=eq.${programme.id}`);
    const codes = new Set(rows.map((r) => normCode(r.code)));
    for (const row of rows) {
      if (!new RegExp(`^${from}\\s*\\d`, "i").test(String(row.code || ""))) continue;
      const code = String(row.code).replace(new RegExp(`^${from}`, "i"), to);
      // The real code is already stored: this row is its old-shell duplicate.
      if (codes.has(normCode(code))) {
        if (!DRY_RUN) {
          try {
            await rest(`/courses?id=eq.${row.id}`, { method: "DELETE" });
          } catch (err) {
            console.log(`  ✗ couldn't drop duplicate ${row.code}: ${err.message}`);
            continue;
          }
        }
        console.log(`  − ${row.code} (duplicate of ${code})${DRY_RUN ? " (dry run)" : " removed"}`);
        continue;
      }
      if (!DRY_RUN) {
        try {
          await rest(`/courses?id=eq.${row.id}`, {
            method: "PATCH",
            body: JSON.stringify({ code }),
          });
        } catch (err) {
          // The target code exists under another programme: this row is the
          // old spelling of the same course, so drop it.
          if (/\b409\b|23505/.test(err.message)) {
            await rest(`/courses?id=eq.${row.id}`, { method: "DELETE" });
            console.log(`  − ${row.code} (duplicate of ${code}) removed`);
            continue;
          }
          throw err;
        }
      }
      codes.delete(normCode(row.code));
      codes.add(normCode(code));
      console.log(`  ↔ ${row.code} → ${code}${DRY_RUN ? " (dry run)" : ""}`);
    }
  }

  if (!DRY_RUN && localRenamed) {
    writeFileSync(join(ROOT, ".ollin-courses.json"), JSON.stringify(localCourses, null, 2) + "\n");
    console.log(`• Local file: ${localRenamed} course code(s) renamed.`);
  }
}

// ─────────────────────────────────────────────────────────────────────

async function main() {
  console.log(
    `Course catalogue → ${COURSES.length} rows for ${PROGRAMME_CODES.length} programmes` +
      (SEMESTER_FILTER ? ` (semester ${SEMESTER_FILTER} only)` : "") +
      ` (${CURATED_COURSES.length} curated, ${HARVESTED_COURSES.length} from the Uhall timetable` +
      (HARVESTED_DROPPED ? `, ${HARVESTED_DROPPED} shared code(s) dropped` : "") +
      `)\n`
  );
  if (!LIST_ONLY) {
    await removeLegacyProgrammes();
    await renameLegacyCodes();
  }
  await seedSupabase();
  seedLocalFile();
}

main().catch((err) => {
  console.error("\nSeeding failed:", err.message);
  process.exit(1);
});
