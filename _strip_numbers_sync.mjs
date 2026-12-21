/**
 * Resume the Supabase sync for _strip_numbers.mjs.
 * Uses .cache/questions.before-number-strip.json (old text) and
 * .ollin-questions.json (new text) and updates only rows that still differ.
 */
import { readFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const READ = (n) => JSON.parse(readFileSync(n, "utf8"));
function loadEnv() {
  for (const name of [".env.local", ".env"]) {
    if (!existsSync(name)) continue;
    const env = {};
    for (const line of readFileSync(name, "utf-8").split(/\r?\n/)) {
      const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (m) env[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
    }
    return env;
  }
  throw new Error("No .env.local found");
}
function uuidFrom(seed) {
  const hex = createHash("sha1").update(`ollin-past-questions:${seed}`).digest("hex").slice(0, 32);
  const v = hex.slice(0, 12) + "4" + hex.slice(13, 16) + "8" + hex.slice(17, 32);
  return `${v.slice(0, 8)}-${v.slice(8, 12)}-${v.slice(12, 16)}-${v.slice(16, 20)}-${v.slice(20, 32)}`;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function retry(label, fn, tries = 6) {
  for (let i = 1; i <= tries; i++) {
    try {
      const res = await fn();
      if (res?.error) throw new Error(res.error.message);
      return res;
    } catch (e) {
      if (i === tries) throw new Error(`${label}: ${e.message}`);
      console.log(`${label} failed (${e.message}) — retry ${i}`);
      await sleep(1500 * i);
    }
  }
}

const oldArr = READ(".cache/questions.before-number-strip.json");
const newArr = READ(".ollin-questions.json");
const newById = new Map(newArr.map((q) => [q.id, q]));
const changes = [];
for (const o of oldArr) {
  const n = newById.get(o.id);
  if (n && n.question_text !== o.question_text) changes.push({ id: o.id, text: n.question_text });
}
console.log(`local changes: ${changes.length}`);

const env = loadEnv();
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
let need = [], missing = 0;
for (let i = 0; i < changes.length; i += 100) {
  const chunk = changes.slice(i, i + 100);
  const map = new Map(chunk.map((c) => [uuidFrom(c.id), c]));
  const r = await retry("select", () => db.from("questions").select("id,question_text").in("id", [...map.keys()]));
  const rows = r.data || [];
  const seen = new Set();
  for (const row of rows) {
    seen.add(row.id);
    const c = map.get(row.id);
    if (row.question_text !== c.text) need.push(c);
  }
  missing += chunk.length - rows.length;
  console.log(`checked ${Math.min(i + 100, changes.length)}/${changes.length}, need update ${need.length}`);
}
let ok = 0;
for (let i = 0; i < need.length; i += 25) {
  await Promise.all(need.slice(i, i + 25).map(async (c) => {
    try {
      const r = await retry("update", () => db.from("questions").update({ question_text: c.text }).eq("id", uuidFrom(c.id)).select("id"));
      if (r.data && r.data.length) ok++;
    } catch (e) { console.log("  !", c.id, e.message); }
  }));
  if (i % 250 === 0) console.log(`updated ${ok}/${need.length}`);
}
console.log(`supabase: updated ${ok}/${need.length}, missing remote ${missing}`);
