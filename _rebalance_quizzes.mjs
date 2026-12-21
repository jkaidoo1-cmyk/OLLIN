/**
 * Rebalance Past Questions quizzes so each quiz has 10 to 50 questions.
 * Groups quizzes by subject (base title), pools their questions and splits them:
 *   <40 -> 1 part, 40-50 -> 2, 51-80 -> 3, 81-100 -> 4, 101-130 -> 5,
 *   131-150 -> 6, >150 -> about 25 per part.
 * Groups with 0 questions are deleted. Groups with 1-9 questions are left as is.
 * Updates Supabase and the local store. Run with --apply to write.
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { randomBytes, createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const APPLY = process.argv.includes("--apply");
const READ = (n) => JSON.parse(readFileSync(n, "utf8"));
const WRITE = (n, v) => writeFileSync(n, JSON.stringify(v, null, 2));
const now = () => new Date().toISOString();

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
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchAll(table, columns) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    let data = null;
    for (let attempt = 1; attempt <= 8; attempt++) {
      const r = await db.from(table).select(columns).order("id").range(from, from + 999);
      if (!r.error) { data = r.data; break; }
      if (attempt === 8) throw new Error(`${table}: ${r.error.message}`);
      await sleep(1000 * attempt);
    }
    out.push(...(data || []));
    if (!data || data.length < 1000) return out;
  }
}
async function upsert(table, rows, options, label) {
  for (let i = 0; i < rows.length; i += 50) {
    const chunk = rows.slice(i, i + 50);
    for (let attempt = 1; attempt <= 8; attempt++) {
      const { error } = await db.from(table).upsert(chunk, options);
      if (!error) break;
      if (attempt === 8) throw new Error(`${label} ${i}: ${error.message}`);
      console.log(`${label} ${i}: ${error.message} - retry`);
      await sleep(1200 * attempt);
    }
  }
}
async function del(table, ids) {
  for (const id of ids) {
    for (let attempt = 1; attempt <= 8; attempt++) {
      const { error } = await db.from(table).delete().eq("id", id);
      if (!error) break;
      if (attempt === 8) throw new Error(`delete ${table} ${id}: ${error.message}`);
      await sleep(1200 * attempt);
    }
  }
}

const baseTitle = (t) => t.replace(/\s*·\s*Part \d+ of \d+$/, "").replace(/\s+—\s+Past Questions.*$/, "").trim();
function partCount(n) {
  if (n < 40) return 1;
  if (n <= 50) return 2;
  if (n <= 80) return 3;
  if (n <= 100) return 4;
  if (n <= 130) return 5;
  if (n <= 150) return 6;
  return Math.ceil(n / 25);
}

const allQuizzes = await fetchAll("quizzes", "*");
const pqQuizzes = allQuizzes.filter((q) => /— Past Questions/.test(q.title));
const qCount = await db.from("questions").select("id", { count: "exact", head: true });
console.log("quizzes", allQuizzes.length, "past-question quizzes", pqQuizzes.length, "questions", qCount.count);
const pqIds = new Set(pqQuizzes.map((q) => q.id));
const questions = (await fetchAll("questions", "*")).filter((q) => pqIds.has(q.quiz_id));
const links = (await fetchAll("saved_quizzes", "id,quiz_id,course_id")).filter((l) => pqIds.has(l.quiz_id));
const attempts = (await fetchAll("quiz_attempts", "id,quiz_id")).filter((a) => pqIds.has(a.quiz_id));
console.log("questions in pq quizzes", questions.length, "links", links.length, "attempts", attempts.length);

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

const groups = new Map();
for (const q of pqQuizzes) {
  const b = baseTitle(q.title);
  if (!groups.has(b)) groups.set(b, []);
  groups.get(b).push(q);
}

const localQuizzes = READ(".ollin-quizzes.json");
const localQuestions = READ(".ollin-questions.json");
const localLinks = READ(".ollin-saved-quizzes.json");
const remoteToLocal = new Map(localQuizzes.map((q) => [uuidFrom(q.id), q.id]));
const localQuestionByUuid = new Map(localQuestions.map((q) => [uuidFrom(q.id), q]));
const shareTaken = new Set(allQuizzes.map((q) => q.share_code));
function newShareCode() {
  let code;
  do code = `OLLIN-${randomBytes(3).toString("hex").toUpperCase()}`;
  while (shareTaken.has(code));
  shareTaken.add(code);
  return code;
}
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);

const plan = [];
let skippedSmall = [], skippedNoLocal = [];
for (const [base, group] of [...groups].sort((a, b) => a[0].localeCompare(b[0]))) {
  const list = group.map((q) => ({ ...q, qs: qByQuiz.get(q.id) || [] }));
  const total = list.reduce((s, x) => s + x.qs.length, 0);
  const allOk = list.every((x) => x.qs.length >= 10 && x.qs.length <= 50);
  if (allOk) continue;
  if (total === 0) { plan.push({ base, action: "delete-empty", list, total }); continue; }
  if (total < 10) { skippedSmall.push(`${base}: ${total} q`); continue; }
  const k = partCount(total);
  // Keep quizzes with attempts among the surviving slots.
  list.sort((a, b) => (attemptsByQuiz.get(b.id) ? 1 : 0) - (attemptsByQuiz.get(a.id) ? 1 : 0) || String(a.created_at).localeCompare(String(b.created_at)) || a.id.localeCompare(b.id));
  plan.push({ base, action: "rebalance", list, total, k });
}

for (const p of plan) {
  if (p.action === "delete-empty") { console.log(`DELETE EMPTY ${p.base} (${p.list.length} quiz)`); continue; }
  const pools = p.list.flatMap((x) => x.qs.slice().sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0)));
  const sizes = [];
  let base_ = Math.floor(p.total / p.k), rem = p.total % p.k;
  for (let i = 0; i < p.k; i++) sizes.push(base_ + (i < rem ? 1 : 0));
  console.log(`${p.base}: ${p.total} q from [${p.list.map((x) => x.qs.length).join(",")}] -> ${p.k} part(s) [${sizes.join(",")}]`);
}
console.log("\ntoo small (1-9 q, left as is):", skippedSmall.length);
for (const s of skippedSmall) console.log("  ", s);
if (skippedNoLocal.length) { console.log("skipped (missing in local):"); skippedNoLocal.forEach((s) => console.log("  ", s)); }
if (!APPLY) { console.log("\ndry run: no writes"); process.exit(0); }

// Backup once.
if (!existsSync(".cache/rebalance-backup.json")) {
  writeFileSync(".cache/rebalance-backup.json", JSON.stringify({ quizzes: allQuizzes, questions, links, at: now() }, null, 1));
}

const quizUpserts = [];
const quizDeletes = [];
const questionUpserts = [];
const linkUpserts = [];
const attemptUpdates = [];
const newLocalQuizzes = [];
const localQuizUpdates = new Map();
const localQuizDeletes = new Set();
const localQuestionUpdates = new Map();
const localLinkKeysToRemove = new Set();
const localLinksToAdd = [];
const at = now();

for (const p of plan) {
  if (p.action === "delete-empty") {
    for (const x of p.list) {
      quizDeletes.push(x.id);
      const lid = remoteToLocal.get(x.id);
      if (lid) localQuizDeletes.add(lid);
    }
    continue;
  }
  const slots = [];
  const localTemplate = p.list.map((x) => localQuizzes.find((lq) => lq.id === remoteToLocal.get(x.id))).find(Boolean);
  const baseLocalId = localTemplate ? localTemplate.id : `pq-rebal-${slug(p.base)}`;
  for (let i = 0; i < p.k; i++) {
    if (i < p.list.length) {
      const src = p.list[i];
      const localId = remoteToLocal.get(src.id) || null;
      const title = p.k === 1 ? `${p.base} — Past Questions` : `${p.base} — Past Questions · Part ${i + 1} of ${p.k}`;
      const rq = { ...src, title, updated_at: at };
      delete rq.qs;
      quizUpserts.push(rq);
      if (localId) localQuizUpdates.set(localId, { title, updated_at: at });
      slots.push({ remote: rq, localId, isNew: false });
    } else {
      const template = p.list[0];
      const localId = `${baseLocalId}-r${i + 1}`;
      const title = `${p.base} — Past Questions · Part ${i + 1} of ${p.k}`;
      const rq = { ...template, id: uuidFrom(localId), title, share_code: newShareCode(), created_at: at, updated_at: at };
      delete rq.qs;
      quizUpserts.push(rq);
      if (localTemplate) {
        newLocalQuizzes.push({ ...localTemplate, id: localId, title, share_code: rq.share_code, created_at: at, updated_at: at });
      }
      slots.push({ remote: rq, localId: localTemplate ? localId : null, isNew: true });
    }
  }
  // Extra quizzes beyond k: move their questions and attempts, then delete.
  const extras = p.list.slice(p.k);
  for (const x of extras) {
    quizDeletes.push(x.id);
    const lid = remoteToLocal.get(x.id);
    if (lid) localQuizDeletes.add(lid);
    for (const a of attempts) if (a.quiz_id === x.id) attemptUpdates.push({ ...a, quiz_id: slots[0].remote.id });
  }
  // Pool questions in order, then assign to slots.
  const pools = p.list.flatMap((x) => x.qs.slice().sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0)));
  let idx = 0;
  for (let i = 0; i < slots.length; i++) {
    const size = Math.floor(p.total / p.k) + (i < p.total % p.k ? 1 : 0);
    for (let j = 0; j < size; j++) {
      const q = pools[idx++];
      questionUpserts.push({ ...q, quiz_id: slots[i].remote.id, order_index: j });
      const lq = localQuestionByUuid.get(q.id);
      if (lq && slots[i].localId) localQuestionUpdates.set(lq.id, { quiz_id: slots[i].localId, order_index: j });
    }
  }
  // Course links: union goes to every slot.
  const courseIds = [...new Set(p.list.flatMap((x) => (linkByQuiz.get(x.id) || []).map((l) => l.course_id)))];
  for (const s of slots) {
    const have = new Set((linkByQuiz.get(s.remote.id) || []).map((l) => l.course_id));
    for (const cid of courseIds) {
      if (!have.has(cid)) { have.add(cid); linkUpserts.push({ quiz_id: s.remote.id, course_id: cid }); }
    }
  }
  // Local links: union of the group's links goes to every local slot; drop links of deleted extras.
  const groupLocalIds = new Set(p.list.map((x) => remoteToLocal.get(x.id)).filter(Boolean));
  const removedLocal = new Set(extras.map((x) => remoteToLocal.get(x.id)).filter(Boolean));
  for (const l of localLinks) {
    if (removedLocal.has(l.quiz_id)) localLinkKeysToRemove.add(`${l.quiz_id}|${l.course_id}`);
  }
  const localCourseIds = [...new Set(localLinks.filter((l) => groupLocalIds.has(l.quiz_id)).map((l) => l.course_id))];
  for (const s of slots) {
    if (!s.localId) continue;
    const have = new Set(localLinks.filter((l) => l.quiz_id === s.localId).map((l) => l.course_id));
    for (const cid of localCourseIds) {
      if (!have.has(cid)) { have.add(cid); localLinksToAdd.push({ quiz_id: s.localId, course_id: cid, saved_at: at }); }
    }
  }
}

console.log(`\nupserts: quizzes ${quizUpserts.length}, questions ${questionUpserts.length}, links ${linkUpserts.length}; deletes: quizzes ${quizDeletes.length}; attempt updates: ${attemptUpdates.length}`);
await upsert("quizzes", quizUpserts, { onConflict: "id" }, "quizzes");
await upsert("questions", questionUpserts, { onConflict: "id" }, "questions");
if (linkUpserts.length) await upsert("saved_quizzes", linkUpserts, { onConflict: "quiz_id,course_id", ignoreDuplicates: true }, "links");
if (attemptUpdates.length) await upsert("quiz_attempts", attemptUpdates, { onConflict: "id" }, "attempts");
await del("quizzes", quizDeletes);

// Local store.
const keptLocalQuizzes = localQuizzes.filter((q) => !localQuizDeletes.has(q.id)).map((q) => (localQuizUpdates.has(q.id) ? { ...q, ...localQuizUpdates.get(q.id) } : q));
WRITE(".ollin-quizzes.json", [...keptLocalQuizzes, ...newLocalQuizzes]);
const updatedLocalQuestions = localQuestions.map((q) => (localQuestionUpdates.has(q.id) ? { ...q, ...localQuestionUpdates.get(q.id) } : q));
WRITE(".ollin-questions.json", updatedLocalQuestions);
const keptLocalLinks = localLinks.filter((l) => !localLinkKeysToRemove.has(`${l.quiz_id}|${l.course_id}`));
const seenKeys = new Set(keptLocalLinks.map((l) => `${l.quiz_id}|${l.course_id}`));
for (const l of localLinksToAdd) { const k = `${l.quiz_id}|${l.course_id}`; if (!seenKeys.has(k)) { seenKeys.add(k); keptLocalLinks.push(l); } }
WRITE(".ollin-saved-quizzes.json", keptLocalLinks);
console.log("local store updated");
