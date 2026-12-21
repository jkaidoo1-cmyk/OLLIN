/**
 * Merge Past Questions quizzes that have fewer than 10 questions and no images
 * into the other quizzes of the same subject (or into one quiz when only small
 * ones exist for that subject). The small quiz row is removed after its
 * questions (and any missing course links) move to the target quiz.
 *
 * Run with --dry-run to see the plan without writing.
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const DRY = process.argv.includes("--dry-run");
const env = {};
for (const line of readFileSync(".env.local", "utf-8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) env[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
}
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

function uuidFrom(seed) {
  const hex = createHash("sha1").update(`ollin-past-questions:${seed}`).digest("hex").slice(0, 32);
  const v = hex.slice(0, 12) + "4" + hex.slice(13, 16) + "8" + hex.slice(17, 32);
  return `${v.slice(0, 8)}-${v.slice(8, 12)}-${v.slice(12, 16)}-${v.slice(16, 20)}-${v.slice(20, 32)}`;
}

async function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error("request timeout")), ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

async function all(table, columns) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    let data = null;
    let error = null;
    for (let attempt = 1; attempt <= 15; attempt++) {
      try {
        const r = await withTimeout(
          db.from(table).select(columns).order("id").range(from, from + 999),
          45000
        );
        data = r.data;
        error = r.error;
      } catch (e) {
        data = null;
        error = { message: e.message || String(e) };
      }
      if (!error) break;
      console.log(`${table} retry ${attempt}: ${error.message}`);
      if (attempt === 15) break;
      await new Promise((res) => setTimeout(res, Math.min(8000, 1500 * attempt)));
    }
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...(data || []));
    console.log(`${table}: ${out.length} rows`);
    if (!data || data.length < 1000) return out;
  }
}

const quizzes = await all("quizzes", "*");
const questions = await all("questions", "*");
const links = await all("saved_quizzes", "id,quiz_id,course_id");
const attempts = await all("quiz_attempts", "id,quiz_id");

const qByQuiz = new Map();
for (const q of questions) {
  if (!qByQuiz.has(q.quiz_id)) qByQuiz.set(q.quiz_id, []);
  qByQuiz.get(q.quiz_id).push(q);
}
const linkByQuiz = new Map();
for (const l of links) {
  if (!linkByQuiz.has(l.quiz_id)) linkByQuiz.set(l.quiz_id, []);
  linkByQuiz.get(l.quiz_id).push(l);
}
const attemptsByQuiz = new Map();
for (const a of attempts) attemptsByQuiz.set(a.quiz_id, (attemptsByQuiz.get(a.quiz_id) || 0) + 1);

const hasImage = (q) => {
  const f = q.figure;
  return !!f && (typeof f === "string" ? f.length > 0 : Object.keys(f || {}).length > 0);
};

function baseTitle(title) {
  return title
    .replace(/\s*·\s*Part \d+ of \d+$/, "")
    .replace(/\s+—\s+Past Questions.*$/, "")
    .trim();
}
function isPastQuestionQuiz(title) {
  return /— Past Questions/.test(title) && !title.includes("Technical Drawing — Past Questions (2018");
}

const groups = new Map();
for (const quiz of quizzes) {
  if (!isPastQuestionQuiz(quiz.title)) continue;
  const base = baseTitle(quiz.title);
  if (!groups.has(base)) groups.set(base, []);
  groups.get(base).push(quiz);
}

const merges = []; // { small, target, reason }
const skipped = [];
for (const [base, list] of groups) {
  const info = list.map((q) => {
    const qs = qByQuiz.get(q.id) || [];
    return {
      quiz: q,
      n: qs.length,
      images: qs.filter(hasImage).length,
      attempts: attemptsByQuiz.get(q.id) || 0,
    };
  });
  const small = info.filter((x) => x.n < 10);
  if (!small.length) continue;
  const large = info.filter((x) => x.n >= 10);

  const eligible = [];
  for (const s of small) {
    if (s.images > 0) { skipped.push(`${s.quiz.title} (${s.n} q): has ${s.images} image question(s)`); continue; }
    if (s.attempts > 0) { skipped.push(`${s.quiz.title} (${s.n} q): has ${s.attempts} attempt(s)`); continue; }
    eligible.push({ ...s, count: s.n });
  }
  if (!eligible.length) continue;

  if (large.length) {
    const targets = large.map((x) => ({ ...x, count: x.n }));
    // Add the biggest small quizzes first so they get a good target.
    for (const s of eligible.sort((a, b) => b.n - a.n || a.quiz.title.localeCompare(b.quiz.title))) {
      const room = targets.filter((t) => t.count + s.n < 40);
      const pool = room.length ? room : targets;
      pool.sort((a, b) => a.count - b.count || a.quiz.title.localeCompare(b.quiz.title) || a.quiz.id.localeCompare(b.quiz.id));
      const target = pool[0];
      target.count += s.n;
      merges.push({ small: s, target, base });
    }
  } else {
    // No large quiz: merge all small no-image quizzes into one of them.
    const sorted = eligible.slice().sort((a, b) => b.n - a.n || a.quiz.title.localeCompare(b.quiz.title));
    const target = { ...sorted[0], count: sorted[0].n };
    for (const s of sorted.slice(1)) {
      target.count += s.n;
      merges.push({ small: s, target, base, renameTargetTo: `${base} — Past Questions` });
    }
  }
}

// Group the plan per small quiz.
console.log(`quizzes: ${quizzes.length}, small no-image eligible: ${merges.length}, skipped: ${skipped.length}`);
for (const line of skipped) console.log("  SKIP", line);
const byBase = new Map();
for (const m of merges) {
  if (!byBase.has(m.base)) byBase.set(m.base, []);
  byBase.get(m.base).push(m);
}
for (const [base, list] of [...byBase].sort((a, b) => a[0].localeCompare(b[0]))) {
  console.log(`\n${base}: ${list.length} small quiz(zes) merged`);
  for (const m of list) console.log(`  ${m.small.n}q "${m.small.quiz.title}" -> "${m.target.quiz.title}" (${m.target.count} q after)`);
}

if (DRY) {
  console.log("\ndry run: no writes");
  process.exit(0);
}

// ── Apply to Supabase ──────────────────────────────────────────
const targetQuestionsNow = new Map();
const targetLinksNow = new Map();
for (const m of merges) {
  if (!targetQuestionsNow.has(m.target.quiz.id)) {
    targetQuestionsNow.set(m.target.quiz.id, (qByQuiz.get(m.target.quiz.id) || []).length);
  }
  if (!targetLinksNow.has(m.target.quiz.id)) {
    targetLinksNow.set(m.target.quiz.id, new Set((linkByQuiz.get(m.target.quiz.id) || []).map((l) => l.course_id)));
  }
}

let moved = 0;
for (const m of merges) {
  const smallId = m.small.quiz.id;
  const targetId = m.target.quiz.id;
  const smallQs = (qByQuiz.get(smallId) || []).slice().sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0));
  let order = targetQuestionsNow.get(targetId);
  const { data: maxRows } = await db
    .from("questions")
    .select("order_index")
    .eq("quiz_id", targetId)
    .order("order_index", { ascending: false })
    .limit(1);
  if (maxRows && maxRows.length) order = Math.max(order, (maxRows[0].order_index ?? -1) + 1);
  for (const q of smallQs) {
    for (let attempt = 1; attempt <= 6; attempt++) {
      const { error } = await db.from("questions").update({ quiz_id: targetId, order_index: order }).eq("id", q.id);
      if (!error) break;
      if (attempt === 6) throw new Error(`move question ${q.id}: ${error.message}`);
      await new Promise((res) => setTimeout(res, 1200 * attempt));
    }
    order++;
    moved++;
  }
  targetQuestionsNow.set(targetId, order);

  // Copy any course link the target does not have yet.
  const have = targetLinksNow.get(targetId);
  for (const l of linkByQuiz.get(smallId) || []) {
    if (have.has(l.course_id)) continue;
    have.add(l.course_id);
    for (let attempt = 1; attempt <= 6; attempt++) {
      const { error } = await db.from("saved_quizzes").upsert({ quiz_id: targetId, course_id: l.course_id }, { onConflict: "quiz_id,course_id", ignoreDuplicates: true });
      if (!error) break;
      if (attempt === 6) throw new Error(`copy link: ${error.message}`);
      await new Promise((res) => setTimeout(res, 1200 * attempt));
    }
  }

  if (m.renameTargetTo) {
    for (let attempt = 1; attempt <= 6; attempt++) {
      const { error } = await db.from("quizzes").update({ title: m.renameTargetTo, updated_at: new Date().toISOString() }).eq("id", targetId);
      if (!error) break;
      if (attempt === 6) throw new Error(`rename target: ${error.message}`);
      await new Promise((res) => setTimeout(res, 1200 * attempt));
    }
  }

  // Delete the small quiz row (cascades its old links and any remaining rows).
  for (let attempt = 1; attempt <= 6; attempt++) {
    const { error } = await db.from("quizzes").delete().eq("id", smallId);
    if (!error) break;
    if (attempt === 6) throw new Error(`delete ${smallId}: ${error.message}`);
    await new Promise((res) => setTimeout(res, 1200 * attempt));
  }
}
console.log(`\nSupabase: moved ${moved} questions, removed ${merges.length} small quizzes`);

// Verify target counts.
const verifyRows = [...new Set(merges.map((m) => m.target.quiz.id))];
const { data: verifyQ } = await db.from("questions").select("quiz_id").in("quiz_id", verifyRows);
const vc = {};
for (const r of verifyQ || []) vc[r.quiz_id] = (vc[r.quiz_id] || 0) + 1;
console.log("targets:", verifyRows.length, "max questions:", Math.max(...verifyRows.map((id) => vc[id] || 0)));

// ── Apply to local store mirror ────────────────────────────────
if (existsSync(".ollin-quizzes.json")) {
  const localQuizzes = JSON.parse(readFileSync(".ollin-quizzes.json", "utf8"));
  const localQuestions = JSON.parse(readFileSync(".ollin-questions.json", "utf8"));
  const localLinks = JSON.parse(readFileSync(".ollin-saved-quizzes.json", "utf8"));
  const localIdByDb = new Map();
  for (const q of localQuizzes) localIdByDb.set(uuidFrom(q.id), q.id);
  const mergesLocal = merges.filter((m) => localIdByDb.has(m.small.quiz.id) && localIdByDb.has(m.target.quiz.id));
  if (mergesLocal.length) {
    const removeLocalQuizIds = new Set(mergesLocal.map((m) => localIdByDb.get(m.small.quiz.id)));
    const removeLinkKeys = new Set(localLinks.filter((l) => removeLocalQuizIds.has(l.quiz_id)).map((l) => `${l.quiz_id}|${l.course_id}`));
    const at = new Date().toISOString();
    for (const m of mergesLocal) {
      const smallLocal = localIdByDb.get(m.small.quiz.id);
      const targetLocal = localIdByDb.get(m.target.quiz.id);
      const targetExisting = localQuestions.filter((q) => q.quiz_id === targetLocal);
      let order = targetExisting.reduce((max, q) => Math.max(max, (q.order_index ?? -1) + 1), targetExisting.length);
      const smallLocalQs = localQuestions
        .filter((q) => q.quiz_id === smallLocal)
        .sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0));
      for (const q of smallLocalQs) {
        q.quiz_id = targetLocal;
        q.order_index = order++;
      }
      for (const l of localLinks.filter((x) => x.quiz_id === smallLocal)) {
        if (!localLinks.some((x) => x.quiz_id === targetLocal && x.course_id === l.course_id)) {
          localLinks.push({ quiz_id: targetLocal, course_id: l.course_id, saved_at: at });
        }
      }
      if (m.renameTargetTo) {
        const tq = localQuizzes.find((q) => q.id === targetLocal);
        if (tq) { tq.title = m.renameTargetTo; tq.updated_at = at; }
      }
    }
    writeFileSync(".ollin-quizzes.json", JSON.stringify(localQuizzes.filter((q) => !removeLocalQuizIds.has(q.id)), null, 2));
    // Moved questions keep their rows; only their quiz_id changed above.
    writeFileSync(".ollin-questions.json", JSON.stringify(localQuestions, null, 2));
    writeFileSync(".ollin-saved-quizzes.json", JSON.stringify(localLinks.filter((l) => !removeLinkKeys.has(`${l.quiz_id}|${l.course_id}`)), null, 2));
    console.log(`local store: applied ${mergesLocal.length} merges`);
  }
}
