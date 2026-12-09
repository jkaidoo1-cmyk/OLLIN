/**
 * Past-question pipeline: fill in the answer key with the app's AI providers.
 *
 * Some papers in the archive print questions but no answers. The site already
 * holds provider keys (`.ollin-config.json` in file mode, or GROQ_/GEMINI_ env
 * vars) and answers questions the same way at quiz-time completion. This module
 * does that for the archive:
 *
 *   answerQuestions()     multiple-choice batches → zero-based correct option
 *   answerOpenQuestions() written papers (no options) → short answer / model
 *                         answer with a marking rubric
 *
 * Nothing is invented: a question whose options were not printed with it is
 * never sent to the multiple-choice pass, and an item the model will not settle
 * stays unanswered (and is dropped by the caller, because the app cannot grade
 * it).
 */

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const GEMINI_URL =
  "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const GEMINI_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-flash-lite-latest",
  "gemini-3.5-flash",
  "gemini-flash-latest",
];
const GROQ_MODEL = "openai/gpt-oss-20b";
const TIMEOUT_MS = 90_000;
const BATCH = 20;
const OPEN_BATCH = 5;
const RETRY_BATCH = 3;

/** Every provider key this machine can use, env first, then the config file. */
export function loadKeys() {
  const keys = [];
  const add = (provider, raw) => {
    const key = String(raw || "").trim();
    if (!key) return;
    if (keys.some((k) => k.key === key)) return;
    keys.push({ provider, key });
  };

  for (const name of ["GEMINI_API_KEY", "GEMINI_API_KEYS"]) {
    for (const k of String(process.env[name] || "").split(",")) {
      if (k.trim()) add("gemini", k);
    }
  }
  for (const name of ["GROQ_API_KEY", "GROQ_API_KEYS"]) {
    for (const k of String(process.env[name] || "").split(",")) {
      if (k.trim()) add("groq", k);
    }
  }

  const configPath = join(process.cwd(), ".ollin-config.json");
  if (existsSync(configPath)) {
    try {
      const config = JSON.parse(readFileSync(configPath, "utf-8"));
      for (const entry of config.api_keys || []) {
        if (entry.enabled === false) continue;
        add(entry.provider === "groq" ? "groq" : "gemini", entry.key);
      }
    } catch {
      /* a broken config file must not stop the import */
    }
  }
  return keys;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ─── Multiple choice ────────────────────────────────────────────────

function buildChoicePrompt(subject, items, fileName) {
  const list = items
    .map((item, i) => {
      const opts = item.options.map((text, index) => `   ${index}) ${text}`).join("\n");
      return `${i + 1}. ${item.question}\n${opts}`;
    })
    .join("\n");

  return `Solve these exam questions. Subject: ${subject}${fileName ? ` (paper: ${fileName})` : ""}.
The paper prints no answer key. Choose the correct option for each question from your knowledge of the subject.
Rules:
- index is the ZERO-BASED position of the correct option in that question's list.
- Answer every question. If no option is defensibly correct, use null instead of a guess.
- Never rewrite the question or add options.
- why: max 8 words giving the reason.

Questions:
${list}

JSON only:
{"answers":[{"n":1,"index":2,"why":""}]}`;
}

// ─── Written papers (no options) ────────────────────────────────────

function buildOpenPrompt(subject, items, fileName) {
  const list = items.map((item, i) => `${i + 1}. ${item.question}`).join("\n");
  return `Answer these exam questions. Subject: ${subject}${fileName ? ` (paper: ${fileName})` : ""}.
The paper prints no answer key.
Rules:
- A question that asks for a fact, a definition, a name or a value is type "short_answer": answer in at most 20 words.
- A question that asks to explain, describe, discuss, derive, compare or justify is type "theory": answer is the model answer, 2-5 complete sentences that settle the question on its own; rubric lists the points a full-mark answer must contain, 3-6 points separated by semicolons.
- Never invent facts or numbers. If the question needs a figure, a diagram or data that the text does not give, set skip to true.
- Return the same questions, in the same order, one answer each.
- There are exactly ${items.length} questions. The answers array must have exactly ${items.length} entries, with n running 1 to ${items.length}. Do not stop early and do not group questions together.

Questions:
${list}

JSON only:
{"answers":[{"n":1,"type":"short_answer","answer":"","rubric":"","skip":false}]}`;
}

// ─── Provider calls ─────────────────────────────────────────────────

async function callModel(provider, model, apiKey, prompt, maxTokens) {
  const url = provider === "gemini" ? GEMINI_URL : GROQ_URL;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: "Output valid JSON only. No markdown." },
          { role: "user", content: prompt },
        ],
        temperature: 0.1,
        max_tokens: maxTokens,
      }),
      signal: controller.signal,
    });
    if (!response.ok) {
      const text = await response.text();
      const error = new Error(`API Error (${response.status}) ${model}: ${text.slice(0, 200)}`);
      error.status = response.status;
      throw error;
    }
    const data = await response.json();
    const content = data.choices?.[0]?.message?.content;
    if (!content) throw new Error("Empty response from service.");
    return content;
  } finally {
    clearTimeout(timer);
  }
}

/** Parse the model's JSON, tolerating code fences and a chatty preamble. */
function parseJSON(raw) {
  let text = String(raw)
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/, "")
    .replace(/\s*```$/, "")
    .trim();
  const first = text.indexOf("{");
  const last = text.lastIndexOf("}");
  if (first !== -1 && last > first) text = text.slice(first, last + 1);
  const parsed = JSON.parse(text);
  return Array.isArray(parsed.answers) ? parsed.answers : [];
}

/**
 * Ask one provider chain for one batch and map the reply back to item indexes.
 * `pick(answer, item)` returns the value to store, or null to leave it out.
 */
async function solveBatch(key, prompt, maxTokens, items, pick) {
  const models = key.provider === "gemini" ? GEMINI_MODELS : [GROQ_MODEL];
  let lastError = null;

  for (let attempt = 0; attempt < 2; attempt++) {
    for (const model of models) {
      try {
        const raw = await callModel(key.provider, model, key.key, prompt, maxTokens);
        const answers = parseJSON(raw);
        const out = new Map();
        for (const answer of answers) {
          const n = Number(answer.n);
          if (!Number.isInteger(n) || n < 1 || n > items.length) continue;
          const value = pick(answer, items[n - 1]);
          if (value === null || value === undefined) continue;
          out.set(n, value);
        }
        if (out.size) return out;
        lastError = new Error("The model returned no usable answers.");
      } catch (error) {
        lastError = error;
        const status = Number(error.status);
        if (status === 401 || status === 403) throw error; // bad key: stop this key
        if (status === 429 || status === 503 || status === 404) continue; // next model
        break;
      }
    }
    if (attempt === 0) await sleep(8_000);
  }
  throw lastError || new Error("All service attempts failed.");
}

/** Run every batch, spreading the work over the keys that answer. */
async function runBatches(items, { batchSize, label, promptFor, maxTokens, pick }, onProgress) {
  const keys = loadKeys();
  const answers = new Map();
  if (!keys.length || !items.length) return answers;

  let failedBatches = 0;
  for (let start = 0; start < items.length; start += batchSize) {
    const batch = items.slice(start, start + batchSize);
    const prompt = promptFor(batch);
    const maxTok = maxTokens(batch.length);
    let solved = null;
    for (const key of keys) {
      try {
        solved = await solveBatch(key, prompt, maxTok, batch, pick);
        break;
      } catch (error) {
        console.log(`  ! ${label}${key.provider} failed: ${error.message.slice(0, 120)}`);
      }
    }
    if (!solved) {
      failedBatches++;
      await sleep(3_000);
      continue;
    }
    for (const [n, answer] of solved) answers.set(start + n - 1, answer);
    onProgress?.(Math.min(start + batchSize, items.length), items.length);
    await sleep(1_200);
  }
  if (failedBatches) console.log(`  ! ${label}${failedBatches} batch(es) got no answer`);
  return answers;
}

/**
 * Answer multiple-choice questions.
 *
 * @param {Array<{question: string, options: string[]}>} items
 * @param {{subject: string, fileName?: string, label?: string}} options
 * @returns {Promise<Map<number, {index: number, why: string}>>} item index → answer
 */
export async function answerQuestions(items, options = {}) {
  const subject = options.subject || "the course";
  const label = options.label ? `[${options.label}] ` : "";
  const config = {
    label,
    promptFor: (batch) => buildChoicePrompt(subject, batch, options.fileName),
    maxTokens: (count) => Math.min(8000, 200 + count * 90),
    pick: (answer, item) => {
      const index = answer.index === null || answer.index === undefined ? null : Number(answer.index);
      if (!Number.isInteger(index) || index < 0 || index >= item.options.length) return null;
      return { index, why: typeof answer.why === "string" ? answer.why.trim() : "" };
    },
  };
  const answers = await collect(items, config, BATCH, label, false);
  if (items.length) process.stdout.write("\n");
  return answers;
}

/**
 * Run the batches, then retry once (in small batches) whatever stayed
 * unanswered — the model often skips the few hardest items of a long list.
 */
async function collect(items, config, batchSize, label, retry) {
  const answers = new Map();
  const pass = async (indexes, size) => {
    if (!indexes.length) return;
    const part = await runBatches(
      indexes.map((i) => items[i]),
      { ...config, batchSize: size },
      (done, total) => process.stdout.write(`  . ${label}answered ${done}/${total}\r`)
    );
    for (const [k, value] of part) answers.set(indexes[k], value);
  };

  const all = items.map((_, i) => i);
  await pass(all, batchSize);
  const missing = all.filter((i) => !answers.has(i));
  if (retry && missing.length) {
    process.stdout.write("\n");
    console.log(`  . ${label}retrying ${missing.length} unanswered question(s)`);
    await pass(missing, RETRY_BATCH);
  }
  return answers;
}

/**
 * Answer written-paper questions that have no options. The site grades these
 * against the model answer, so an empty answer is never stored.
 *
 * @param {Array<{question: string}>} items
 * @param {{subject: string, fileName?: string, label?: string}} options
 * @returns {Promise<Map<number, {type: string, answer: string, rubric: string}>>}
 */
export async function answerOpenQuestions(items, options = {}) {
  const subject = options.subject || "the course";
  const label = options.label ? `[${options.label}] ` : "";
  const config = {
    label,
    promptFor: (batch) => buildOpenPrompt(subject, batch, options.fileName),
    maxTokens: (count) => Math.min(8000, 800 + count * 700),
    pick: (answer) => {
      if (answer.skip === true) return null;
      const text = typeof answer.answer === "string" ? answer.answer.trim() : "";
      if (text.length < 12) return null;
      return {
        type: answer.type === "theory" ? "theory" : "short_answer",
        answer: text,
        rubric: typeof answer.rubric === "string" ? answer.rubric.trim() : "",
      };
    },
  };
  const answers = await collect(items, config, OPEN_BATCH, label, true);
  if (items.length) process.stdout.write("\n");
  return answers;
}
