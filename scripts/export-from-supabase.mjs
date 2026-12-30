#!/usr/bin/env node
/**
 * Copy all live data OUT of Supabase into the built-in file store (.ollin-*.json),
 * so the site can run on a VPS without Supabase.
 *
 * Read-only on Supabase: this script only selects rows. It never writes there.
 *
 * Usage (run from quizai/):
 *   node scripts/export-from-supabase.mjs --dry-run   # show counts, write nothing
 *   node scripts/export-from-supabase.mjs             # back up old files, write new ones
 *
 * Before writing, every existing .ollin-*.json file is copied to
 * .cache/supabase-export-<timestamp>/. Old file-mode ids (e.g. "admin-001")
 * are kept wherever the database row came from that file, by matching the
 * stable id rule used by scripts/migrate-to-supabase.mjs and by email.
 *
 * Passwords cannot be read from Supabase. The admin and demo accounts keep the
 * passwords already in .ollin-users.json; every other account has no password
 * until the admin sets one on the Users page.
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const DRY_RUN = process.argv.includes("--dry-run");

function loadEnv() {
  const env = { ...process.env };
  const envPath = join(ROOT, ".env.local");
  if (existsSync(envPath)) {
    for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
      if (m && !(m[1] in env)) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  }
  return env;
}

const env = loadEnv();
const SUPABASE_URL = env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local");
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const isUuid = (v) =>
  typeof v === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

function stableUuid(id) {
  if (isUuid(id)) return id.toLowerCase();
  const h = createHash("md5").update(String(id)).digest("hex");
  return [
    h.slice(0, 8),
    h.slice(8, 12),
    "3" + h.slice(13, 16),
    ((parseInt(h[16], 16) & 0x3) | 0x8).toString(16) + h.slice(17, 20),
    h.slice(20, 32),
  ].join("-");
}

function readJson(name, fallback) {
  const p = join(ROOT, name);
  if (!existsSync(p)) return fallback;
  try {
    return JSON.parse(readFileSync(p, "utf8"));
  } catch {
    console.warn(`  ! could not parse ${name} — using empty list`);
    return fallback;
  }
}

/** Read every row of a table, 1000 at a time. */
async function fetchAll(table, order = "id") {
  const rows = [];
  const PAGE = 1000;
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from(table)
      .select("*")
      .order(order, { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`${table}: ${error.message}`);
    rows.push(...(data || []));
    if (!data || data.length < PAGE) break;
  }
  return rows;
}

/** db uuid -> old file id, for rows that came from the files. */
function reverseMap(localRows) {
  const map = new Map();
  for (const row of localRows || []) {
    if (!row?.id) continue;
    map.set(stableUuid(row.id), row.id);
    if (isUuid(row.id)) map.set(row.id.toLowerCase(), row.id);
  }
  return map;
}

const mapId = (map, id) => {
  if (id == null) return null;
  return map.get(String(id).toLowerCase()) || id;
};

async function downloadFigure(url, name) {
  const dir = join(ROOT, "public", "generated");
  mkdirSync(dir, { recursive: true });
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  writeFileSync(join(dir, name), buf);
  return `/generated/${name}`;
}

async function main() {
  console.log(`\nOLLIN: Supabase → files${DRY_RUN ? "  (DRY RUN — nothing will be written)" : ""}`);
  console.log(`Project: ${SUPABASE_URL}\n`);

  // Existing local files (for id matching and passwords) ----------------------
  const oldUsers = readJson(".ollin-users.json", []);
  const oldPrograms = readJson(".ollin-programs.json", []);
  const oldCourses = readJson(".ollin-courses.json", []);
  const oldQuizzes = readJson(".ollin-quizzes.json", []);
  const oldQuestions = readJson(".ollin-questions.json", []);
  const oldAttempts = readJson(".ollin-attempts.json", []);
  const oldConfig = readJson(".ollin-config.json", {});

  // Read everything from Supabase in parallel ---------------------------------
  const [
    profiles, programs, courses, quizzes, questions,
    attempts, answers, saved, apiKeys, notifications, audit,
  ] = await Promise.all([
    fetchAll("profiles"),
    fetchAll("programs"),
    fetchAll("courses"),
    fetchAll("quizzes"),
    fetchAll("questions"),
    fetchAll("quiz_attempts"),
    fetchAll("attempt_answers"),
    fetchAll("saved_quizzes"),
    fetchAll("api_keys"),
    fetchAll("notifications"),
    fetchAll("audit_log"),
  ]);

  console.log("Read from Supabase:");
  const counts = {
    profiles: profiles.length, programs: programs.length, courses: courses.length,
    quizzes: quizzes.length, questions: questions.length, attempts: attempts.length,
    "attempt answers": answers.length, "saved quizzes": saved.length,
    "api keys": apiKeys.length, notifications: notifications.length, "audit rows": audit.length,
  };
  for (const [k, v] of Object.entries(counts)) console.log(`  ${k.padEnd(16)} ${v}`);

  // ID maps back to the old file ids -------------------------------------------
  const userMap = reverseMap(oldUsers);
  const localByEmail = new Map(
    oldUsers.filter((u) => u?.email).map((u) => [String(u.email).toLowerCase(), u])
  );
  for (const p of profiles) {
    const local = localByEmail.get(String(p.email || "").toLowerCase());
    if (local) userMap.set(String(p.id).toLowerCase(), local.id);
  }
  const programMap = reverseMap(oldPrograms);
  const courseMap = reverseMap(oldCourses);
  const quizMap = reverseMap(oldQuizzes);
  const questionMap = reverseMap(oldQuestions);
  const attemptMap = reverseMap(oldAttempts);

  // 1. Users -------------------------------------------------------------------
  const users = [];
  const seenEmails = new Set();
  for (const p of profiles) {
    const email = String(p.email || "").toLowerCase().trim();
    if (!email) continue;
    const old = localByEmail.get(email);
    const id = mapId(userMap, p.id);
    const u = {
      id,
      email,
      full_name: p.full_name || old?.full_name || email.split("@")[0],
      role: p.role === "admin" ? "admin" : "student",
      program_id: mapId(programMap, p.program_id) || null,
      current_year: p.current_year ?? old?.current_year ?? 1,
      created_at: p.created_at || old?.created_at || new Date().toISOString(),
    };
    if (p.current_semester !== undefined && p.current_semester !== null) {
      u.current_semester = p.current_semester;
    } else if (old?.current_semester !== undefined) {
      u.current_semester = old.current_semester;
    }
    // Keep the password hash already on disk for this account (if any).
    if (old?.password_hash) u.password_hash = old.password_hash;
    else if (old?.password) u.password = old.password;
    users.push(u);
    seenEmails.add(email);
  }
  // Old local accounts with no profile in the database stay as they are.
  for (const old of oldUsers) {
    const email = String(old?.email || "").toLowerCase();
    if (!email || seenEmails.has(email)) continue;
    users.push(old);
    seenEmails.add(email);
  }
  const needsPassword = users.filter((u) => !u.password_hash && !u.password);

  // 2. Programs ----------------------------------------------------------------
  const outPrograms = programs.map((p) => ({
    ...p,
    id: mapId(programMap, p.id),
  }));

  // 3. Courses -----------------------------------------------------------------
  const outCourses = courses.map((c) => ({
    ...c,
    id: mapId(courseMap, c.id),
    program_id: mapId(programMap, c.program_id) || null,
    created_by: mapId(userMap, c.created_by) || null,
  }));

  // 4. Quizzes -----------------------------------------------------------------
  const outQuizzes = quizzes.map((q) => ({
    ...q,
    id: mapId(quizMap, q.id),
    host_id: mapId(userMap, q.host_id) || q.host_id,
    course_id: mapId(courseMap, q.course_id) || null,
  }));

  // 5. Questions ---------------------------------------------------------------
  // Image figures that point into Supabase Storage must be copied out too.
  let movedImages = 0;
  let failedImages = 0;
  const outQuestions = [];
  for (const q of questions) {
    const out = {
      ...q,
      id: mapId(questionMap, q.id),
      quiz_id: mapId(quizMap, q.quiz_id),
    };
    const fig = out.figure;
    if (fig && fig.kind === "image" && typeof fig.src === "string" && fig.src.includes("supabase")) {
      const clean = fig.src.split("?")[0];
      const name = decodeURIComponent(clean.split("/").pop() || `figure-${out.id}.svg`);
      if (DRY_RUN) {
        out.figure = { ...fig, src: `/generated/${name}` };
      } else {
        try {
          out.figure = { ...fig, src: await downloadFigure(fig.src, name) };
          movedImages++;
        } catch (e) {
          console.warn(`  ! image ${name}: ${e.message} — kept the old URL`);
          failedImages++;
        }
      }
    }
    outQuestions.push(out);
  }

  // 6. Saved quiz links --------------------------------------------------------
  const outSaved = saved.map((s) => ({
    quiz_id: mapId(quizMap, s.quiz_id),
    course_id: mapId(courseMap, s.course_id),
    saved_at: s.saved_at || new Date().toISOString(),
  }));

  // 7. Attempts (+ answers folded back into each attempt) ---------------------
  const answersByAttempt = new Map();
  for (const a of answers) {
    const aid = String(a.attempt_id);
    if (!answersByAttempt.has(aid)) answersByAttempt.set(aid, []);
    answersByAttempt.get(aid).push(a);
  }
  const outAttempts = attempts.map((a) => {
    const id = mapId(attemptMap, a.id);
    const { answers: _drop, ...rest } = a;
    const out = {
      ...rest,
      id,
      quiz_id: mapId(quizMap, a.quiz_id),
      participant_id: mapId(userMap, a.participant_id) || null,
    };
    const rows = answersByAttempt.get(String(a.id)) || [];
    if (rows.length) {
      const picks = {};
      const photos = {};
      for (const r of rows) {
        const qid = String(r.question_id || "");
        if (qid.startsWith("photo:")) {
          photos[qid.slice("photo:".length)] = r.selected_answer ?? "";
        } else {
          picks[mapId(questionMap, qid)] = r.selected_answer ?? "";
        }
      }
      if (Object.keys(picks).length) out.answers = picks;
      if (Object.keys(photos).length) out.answer_images = photos;
    }
    return out;
  });

  // 8. Notifications -----------------------------------------------------------
  const outNotifications = notifications.map((n) => ({
    ...n,
    user_id: mapId(userMap, n.user_id) || n.user_id,
    sender_id: mapId(userMap, n.sender_id) || null,
  }));

  // 9. Audit log ---------------------------------------------------------------
  const outAudit = audit.map((a) => ({
    id: a.id,
    at: a.created_at,
    actor_id: mapId(userMap, a.actor_id) || null,
    actor_email: a.actor_email || null,
    action: a.action,
    target_type: a.target_type,
    target_id: a.target_id ?? null,
    detail: a.detail ?? null,
    ip: a.ip ?? null,
  }));

  // 10. Config / API keys ------------------------------------------------------
  const outConfig = {
    ...oldConfig,
    api_keys: apiKeys.length ? apiKeys : (oldConfig.api_keys || []),
    updated_at: new Date().toISOString(),
  };

  // Sanity checks --------------------------------------------------------------
  const quizIds = new Set(outQuizzes.map((q) => q.id));
  const courseIds = new Set(outCourses.map((c) => c.id));
  const programIds = new Set(outPrograms.map((p) => p.id));
  const userIds = new Set(users.map((u) => u.id));
  const problems = [];
  const bad = (label, n) => { if (n > 0) problems.push(`${label}: ${n}`); };
  bad("questions with unknown quiz", outQuestions.filter((q) => !quizIds.has(q.quiz_id)).length);
  bad("quizzes with unknown course", outQuizzes.filter((q) => q.course_id && !courseIds.has(q.course_id)).length);
  bad("quizzes with unknown host", outQuizzes.filter((q) => q.host_id && !userIds.has(q.host_id)).length);
  bad("courses with unknown programme", outCourses.filter((c) => c.program_id && !programIds.has(c.program_id)).length);
  bad("saved links with unknown quiz", outSaved.filter((s) => !quizIds.has(s.quiz_id)).length);
  bad("saved links with unknown course", outSaved.filter((s) => !courseIds.has(s.course_id)).length);
  bad("attempts with unknown quiz", outAttempts.filter((a) => !quizIds.has(a.quiz_id)).length);
  const uniquePairs = new Set(outSaved.map((s) => `${s.quiz_id}|${s.course_id}`)).size;

  console.log("\nResult for the file store:");
  console.log(`  users ${users.length} (${needsPassword.length} need a new password from the admin)`);
  console.log(`  programmes ${outPrograms.length}, courses ${outCourses.length}`);
  console.log(`  quizzes ${outQuizzes.length}, questions ${outQuestions.length}`);
  console.log(`  quiz↔course links ${outSaved.length}${uniquePairs !== outSaved.length ? ` (${outSaved.length - uniquePairs} duplicates!)` : ""}`);
  console.log(`  attempts ${outAttempts.length}, notifications ${outNotifications.length}, audit rows ${outAudit.length}, api keys ${outConfig.api_keys.length}`);
  if (!DRY_RUN || movedImages || failedImages) {
    console.log(`  figures copied out of Supabase Storage: ${movedImages}${failedImages ? `, failed: ${failedImages}` : ""}`);
  }
  if (problems.length) console.log("  ⚠ checks: " + problems.join("; "));
  else console.log("  ✓ links check: every row points to a row that exists");

  if (DRY_RUN) {
    console.log("\nDry run complete — nothing was written. Run without --dry-run to export.");
    if (problems.length) process.exitCode = 2;
    return;
  }

  // Back up, then write --------------------------------------------------------
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupDir = join(ROOT, ".cache", `supabase-export-${stamp}`);
  mkdirSync(backupDir, { recursive: true });
  const names = [
    ".ollin-users.json", ".ollin-programs.json", ".ollin-courses.json",
    ".ollin-quizzes.json", ".ollin-questions.json", ".ollin-attempts.json",
    ".ollin-saved-quizzes.json", ".ollin-notifications.json",
    ".ollin-audit.json", ".ollin-config.json",
  ];
  for (const n of names) {
    const p = join(ROOT, n);
    if (existsSync(p)) copyFileSync(p, join(backupDir, n));
  }
  console.log(`\nBackup of the old files: ${backupDir}`);

  const write = (name, data) => {
    writeFileSync(join(ROOT, name), JSON.stringify(data, null, 2));
    console.log(`  wrote ${name}`);
  };
  write(".ollin-users.json", users);
  write(".ollin-programs.json", outPrograms);
  write(".ollin-courses.json", outCourses);
  write(".ollin-quizzes.json", outQuizzes);
  write(".ollin-questions.json", outQuestions);
  write(".ollin-attempts.json", outAttempts);
  write(".ollin-saved-quizzes.json", outSaved);
  write(".ollin-notifications.json", outNotifications);
  write(".ollin-audit.json", outAudit);
  write(".ollin-config.json", outConfig);

  console.log("\n✓ Export done. Supabase was not changed.");
  console.log("  Accounts without a password must get one from the admin on the Users page:");
  const list = needsPassword.filter((u) => u.email);
  if (list.length) console.log("   " + list.map((u) => u.email).join(", "));
  else console.log("   (none)");
  if (problems.length) process.exitCode = 2;
}

main().catch((err) => {
  console.error("Unexpected error:", err);
  process.exit(1);
});
