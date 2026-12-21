/** Check quota of all Gemini keys: local config + Supabase api_keys table. */
import { readFileSync, existsSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { loadKeys } from "./scripts/past-questions/ai.mjs";

function env() {
  const out = {};
  for (const name of [".env.local", ".env"]) {
    if (!existsSync(name)) continue;
    for (const line of readFileSync(name, "utf8").split(/\r?\n/)) {
      const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (m) out[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
    }
    break;
  }
  return out;
}

const keys = loadKeys().filter((k) => k.provider === "gemini");
try {
  const e = env();
  const db = createClient(e.NEXT_PUBLIC_SUPABASE_URL, e.SUPABASE_SERVICE_ROLE_KEY);
  const { data, error } = await db.from("api_keys").select("*").order("added_at");
  if (error) console.log("supabase keys error:", error.message);
  else {
    for (const k of data || []) {
      const provider = k.provider === "groq" ? "groq" : "gemini";
      if (k.enabled === false) continue;
      if (keys.some((x) => x.key === k.key)) continue;
      keys.push({ provider, key: k.key, source: "supabase" });
    }
    console.log("supabase rows:", (data || []).length);
  }
} catch (err) {
  console.log("supabase err:", err.message);
}
console.log("total keys:", keys.length);

for (let i = 0; i < keys.length; i++) {
  if (keys[i].provider !== "gemini") continue;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent?key=${keys[i].key}`;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 15000);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contents: [{ parts: [{ text: "Say OK" }] }], generationConfig: { maxOutputTokens: 10 } }),
      signal: ctl.signal,
    });
    const t = await res.text();
    console.log(i, keys[i].source || "config", res.status, t.replace(/\s+/g, " ").slice(0, 80));
  } catch (e) {
    console.log(i, keys[i].source || "config", "ERR", e.name, String(e.message || "").slice(0, 50));
  } finally { clearTimeout(timer); }
}
