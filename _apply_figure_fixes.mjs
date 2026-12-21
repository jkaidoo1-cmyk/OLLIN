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

const FIX = ["05f288c751d2", "22c60319e1a2", "9c41fe81d4cd", "b5e9ca23d116", "ef2bc2ef12c0", "5ed469d3c777"];
const REMOVE = [
  "077c1c166500", "21298a8bec13", "2663ca96d9e4", "2c708c2208da", "31d94c0bfe7e", "3ca84663607d",
  "4d1bc8f0eac2", "52b2987921a3", "566363a573a8", "5e2d1ea86068", "6fe7fec40120", "706b5a9b6fe4",
  "805c30504b31", "932f50fa365c", "95e5fb776dfb", "9700ad66882d", "ab1f1da7df71", "b33bcc86b4d5",
  "b489444e86b1", "bd187310b69c", "bd3d68972755", "caabfdaa5728", "d1dbbbda3a87", "de9d2a65b5f0",
  "e09a27abfc12", "e24f5effbe44", "f2e72ead42be", "fcc339602506",
];

const qs = READ(".ollin-questions.json");
copyFileSync(".ollin-questions.json", ".cache/questions.before-figure-fixes.json");
let fixed = 0, removed = 0;
const errors = [];
for (const q of qs) {
  if (!q.figure || !q.figure.src) continue;
  const m = q.figure.src.match(/^\/papers\/([0-9a-f]{12})-(v\d+)\.jpg$/);
  if (!m) continue;
  const hash = m[1];
  if (FIX.includes(hash)) {
    const newSrc = `/papers/${hash}-v6.jpg`;
    if (!existsSync("public" + newSrc)) { errors.push(newSrc); continue; }
    q.figure = { ...q.figure, src: newSrc, caption: "Redrawn figure" };
    await retry("fix fig", () => db.from("questions").update({ figure: q.figure }).eq("id", uuidFrom(q.id)));
    fixed++;
  } else if (REMOVE.includes(hash)) {
    q.figure = null;
    await retry("remove fig", () => db.from("questions").update({ figure: null }).eq("id", uuidFrom(q.id)));
    removed++;
  }
}
if (errors.length) throw new Error("missing redraw files: " + errors.join(", "));
writeFileSync(".ollin-questions.json", JSON.stringify(qs, null, 2));
console.log(`local+supabase: fixed ${fixed} figures, removed ${removed}`);
const { data } = await retry("verify", () => db.from("questions").select("id,figure").not("figure", "is", null));
const srcs = (data || []).map((r) => r.figure?.src);
console.log("remote figures:", srcs.length, "v6:", srcs.filter((s) => /-v6\.jpg$/.test(s)).length, "non-v5/v6:", srcs.filter((s) => s && !/-(v5|v6)\.jpg$/.test(s)));
