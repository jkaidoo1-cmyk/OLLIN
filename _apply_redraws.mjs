import { readFileSync, writeFileSync, copyFileSync, existsSync } from "node:fs";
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
const env = loadEnv();
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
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
const qs = READ(".ollin-questions.json");
copyFileSync(".ollin-questions.json", ".cache/questions.before-redraw.json");
const REMOVE = "/papers/b67fe2b11b27-v2.jpg";
let updated = 0, removed = 0;
const errors = [];
for (const q of qs) {
  if (!q.figure || !q.figure.src) continue;
  const src = q.figure.src;
  if (src === REMOVE) {
    q.figure = null;
    removed++;
    await retry("remove fig", () => db.from("questions").update({ figure: null }).eq("id", uuidFrom(q.id)));
    continue;
  }
  const m = src.match(/^\/papers\/([0-9a-f]{12})-(v2|v4)\.jpg$/);
  if (!m) continue;
  const newSrc = `/papers/${m[1]}-v5.jpg`;
  if (!existsSync("public" + newSrc)) { errors.push(newSrc); continue; }
  q.figure = { ...q.figure, src: newSrc, caption: "Redrawn figure" };
  await retry("update fig", () => db.from("questions").update({ figure: q.figure }).eq("id", uuidFrom(q.id)));
  updated++;
}
if (errors.length) throw new Error("missing redraw files: " + errors.join(", "));
writeFileSync(".ollin-questions.json", JSON.stringify(qs, null, 2));
console.log(`local+supabase: updated ${updated} figures, removed ${removed}`);
// verify
const { data } = await retry("verify", () => db.from("questions").select("id,figure").not("figure", "is", null));
const srcs = (data || []).map((r) => r.figure?.src);
console.log("remote figures:", srcs.length, "non-v5 remaining:", srcs.filter((s) => s && !/-v5\.jpg$/.test(s)));
