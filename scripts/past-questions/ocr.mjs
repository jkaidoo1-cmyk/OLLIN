/**
 * Past-question pipeline: scanned pages → questions with answers.
 *
 * Many papers in the archive have no text layer: every page is one photograph.
 * pdfjs gives nothing for those files, so this module lifts the picture out of
 * each page, turns it into a JPEG with sharp, and sends it to a Gemini key with
 * the same exam-extraction prompt the site uses for an uploaded image. One call
 * per page returns the questions AND their answers, so no second AI pass is
 * needed.
 *
 * Results are cached per file in .cache/ocrq, so a re-run costs nothing.
 */

import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import sharp from "sharp";
import { loadKeys } from "./ai.mjs";

const require = createRequire(import.meta.url);
const CACHE_DIR = join(process.cwd(), ".cache", "ocrq");
const GEMINI = "https://generativelanguage.googleapis.com/v1beta/models";
// gemini-flash-latest is left out on purpose: it often stalls for a minute or
// returns 503, and the three above answer in about a second.
const MODELS = ["gemini-3.5-flash-lite", "gemini-flash-lite-latest", "gemini-3.5-flash"];
const MAX_PAGES = Number(process.env.OLLIN_OCR_MAX_PAGES || 60);
const MAX_WIDTH = 1500;

let pdfjsPromise = null;
async function loadPdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      const globals = globalThis;
      if (typeof globals.DOMMatrix === "undefined") {
        const mod = await import(pathToFileURL(require.resolve("dommatrix")).href);
        globals.DOMMatrix = mod.default ?? mod;
      }
      return import(pathToFileURL(require.resolve("pdfjs-dist/legacy/build/pdf.mjs")).href);
    })();
  }
  return pdfjsPromise;
}

/** One page's pictures as JPEG buffers, biggest first. */
async function pageImages(pdfjs, page) {
  const list = await page.getOperatorList();
  const names = [];
  for (let i = 0; i < list.fnArray.length; i++) {
    const fn = list.fnArray[i];
    if (fn !== pdfjs.OPS.paintImageXObject && fn !== pdfjs.OPS.paintInlineImageXObject) continue;
    const arg = list.argsArray[i][0];
    if (typeof arg === "string") names.push(arg);
    else if (arg && arg.width && arg.data) names.push(arg);
  }

  const out = [];
  for (const name of names) {
    let img = typeof name === "string" ? null : name;
    if (!img) {
      try {
        img = await new Promise((resolve) => {
          const got = page.objs.get(name, resolve);
          if (got && got.width) resolve(got);
        });
      } catch {
        continue;
      }
    }
    if (!img || !img.width || !img.height || !img.data) continue;
    if (img.width * img.height < 20_000) continue; // a logo or a rule, not a page

    const channels = img.kind === 1 ? 1 : img.kind === 2 ? 3 : 4;
    try {
      const buf = await sharp(Buffer.from(img.data), {
        raw: { width: img.width, height: img.height, channels },
      })
        .resize({ width: Math.min(img.width, MAX_WIDTH), withoutEnlargement: true })
        .jpeg({ quality: 84 })
        .toBuffer();
      out.push({ buf, area: img.width * img.height });
    } catch {
      /* a picture sharp cannot open is skipped */
    }
  }
  out.sort((a, b) => b.area - a.area);
  return out.slice(0, 2).map((o) => o.buf);
}

export const PROMPT = `This image is one page of a university exam paper, past paper or quiz.
Extract every question on the page and determine the correct answer for each one.

Rules:
- Copy each question word-for-word. Do not rewrite or invent questions.
- Return every question on the page, in order. Never drop one because it has no answer printed.
- multiple choice: options list ALL choices exactly as printed, without the letter (no "A)", no "a."). correctAnswer is the ZERO-BASED INDEX of the correct option as a string. answerKey is the exact text of that option.
- If a question prints no options, write exactly four distinct plausible options of similar length, put the correct answer among them, and return its zero-based index.
- A one-line factual prompt ("Define osmosis", "State the unit of...") is type "short_answer": no options, the answer text in correctAnswer.
- A question that asks to explain, describe, discuss, derive or justify is type "theory": no options, correctAnswer and answerKey hold the MODEL ANSWER in two to five complete sentences, and explanation holds the expected points (4-8 points separated by semicolons).
- If the paper prints no answer key, solve each question yourself from the subject.
- explanation: max 12 words for multiple choice and short answer; the rubric for theory.
- If the page holds no question (a cover page, a formula sheet, a page of handwriting you cannot read), return an empty questions list.
- Ignore page numbers, headers, examiner names and instructions.

JSON only:
{"subject":"","questions":[{"type":"multiple_choice","question":"","options":["","","",""],"correctAnswer":"0","answerKey":"","explanation":""}]}
subject is the course name printed on the page, copied as written; use "" when the page does not name it.`;

/** Turn the model's item into the shape saveQuiz and resolvePending expect. */
export function toParsed(q, subject) {
  const rawType = String(q.type || "multiple_choice");
  const text = String(q.question || "").replace(/\s+/g, " ").trim();
  if (text.length < 12) return null;
  const options = Array.isArray(q.options)
    ? q.options.map((o) => String(o).replace(/\s+/g, " ").trim()).filter(Boolean)
    : [];
  const answer = String(q.correctAnswer ?? "").trim();
  const explanation = String(q.explanation || "").trim() || null;

  if (options.length >= 2) {
    let index = -1;
    if (/^\d+$/.test(answer)) index = Number(answer);
    else if (/^[a-h]$/i.test(answer)) index = answer.toUpperCase().charCodeAt(0) - 65;
    if (index < 0 || index >= options.length) {
      const key = String(q.answerKey || "").trim().toLowerCase();
      index = options.findIndex((o) => o.toLowerCase() === key || o.toLowerCase() === answer.toLowerCase());
    }
    if (index < 0 || index >= options.length) return null; // no ground truth: cannot grade
    const choices = options.slice(0, 6).map((t, i) => ({ label: String.fromCharCode(97 + i), text: t }));
    return {
      question: text,
      choices,
      correctAnswer: choices[index].text,
      answerLabel: choices[index].label,
      explanation,
      subject,
    };
  }

  if (!answer || answer.length < 2) return null;
  return {
    question: text,
    choices: [],
    correctAnswer: answer,
    answerLabel: null,
    explanation,
    type: rawType === "theory" ? "theory" : "short_answer",
    subject,
  };
}

/**
 * Keep the complete objects of a questions array that was cut short.
 * A long page can hit the token limit and leave the JSON open.
 */
function repairQuestionsArray(text) {
  const start = text.indexOf('[', text.indexOf('"questions"'));
  if (start === -1) return null;
  const items = [];
  let depth = 0;
  let objStart = -1;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (c === "\\") escaped = true;
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') { inString = true; continue; }
    if (c === '{') {
      if (depth === 0) objStart = i;
      depth++;
    } else if (c === '}') {
      depth--;
      if (depth === 0 && objStart !== -1) {
        items.push(text.slice(objStart, i + 1));
        objStart = -1;
      }
    } else if (c === ']' && depth === 0) break;
  }
  if (!items.length) return null;
  return { questions: JSON.parse(`[${items.join(",")}]`), subject: "" };
}

export function parseQuestions(raw) {
  let text = String(raw)
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/, "")
    .replace(/\s*```$/, "")
    .trim();
  const first = text.indexOf("{");
  if (first !== -1) text = text.slice(first);
  try {
    const last = text.lastIndexOf("}");
    const body = last > 0 ? text.slice(0, last + 1) : text;
    const parsed = JSON.parse(body);
    return {
      questions: Array.isArray(parsed.questions) ? parsed.questions : [],
      subject: typeof parsed.subject === "string" ? parsed.subject.trim() : "",
    };
  } catch {
    // The reply hit the token limit: keep the questions that did complete.
    const fixed = repairQuestionsArray(text);
    if (!fixed) throw new Error("unreadable reply");
    const subject = /"subject"\s*:\s*"([^"]*)"/.exec(text);
    return { questions: fixed.questions, subject: subject ? subject[1].trim() : "" };
  }
}

/** Send plain text pages to the same prompt the image reader uses. */
async function readTextPages(text, key, subject) {
  const body = JSON.stringify({
    contents: [
      {
        parts: [
          {
            text:
              `${PROMPT}\n\nSubject: ${subject || "the course"}\n` +
              "Below is the text layer of a few consecutive pages of the same paper. " +
              "Return the questions of all the pages in one list, in page order. " +
              "Ignore any text that is not a question (headers, answers to earlier questions, notes).",
          },
          { text },
        ],
      },
    ],
    generationConfig: { temperature: 0.1, maxOutputTokens: 8192 },
  });

  for (const model of MODELS) {
    const controller = new AbortController();
    // A text request that takes over a minute is not coming back.
    const timer = setTimeout(() => controller.abort(), 60_000);
    try {
      const response = await fetch(`${GEMINI}/${model}:generateContent?key=${key}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        signal: controller.signal,
      });
      if (!response.ok) {
        const detail = await response.text();
        const error = new Error(`AI ${response.status}: ${detail.slice(0, 120)}`);
        error.status = response.status;
        throw error;
      }
      const data = await response.json();
      const out = (data.candidates?.[0]?.content?.parts || [])
        .map((p) => p.text || "")
        .join("")
        .trim();
      if (!out) throw new Error("empty answer");
      return parseQuestions(out);
    } catch (error) {
      const status = Number(error.status);
      if (status === 400 || status === 401 || status === 403) throw error;
      continue; // 429 / 404 / 5xx / bad JSON: next model
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error("every AI model refused");
}

async function readPages(bufs, key, subject) {
  const body = JSON.stringify({
    contents: [
      {
        parts: [
          {
            text:
              `${PROMPT}\n\nSubject: ${subject || "the course"}\n` +
              `The ${bufs.length === 1 ? "image is one page" : `${bufs.length} images are consecutive pages`} of the same paper. ` +
              "Return the questions of all the pages in one list, in page order.",
          },
          ...bufs.map((buf) => ({
            inline_data: { mime_type: "image/jpeg", data: buf.toString("base64") },
          })),
        ],
      },
    ],
    generationConfig: { temperature: 0.1, maxOutputTokens: 8192 },
  });

  for (const model of MODELS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 150_000);
    try {
      const response = await fetch(`${GEMINI}/${model}:generateContent?key=${key}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        signal: controller.signal,
      });
      if (!response.ok) {
        const text = await response.text();
        const error = new Error(`AI ${response.status}: ${text.slice(0, 120)}`);
        error.status = response.status;
        throw error;
      }
      const data = await response.json();
      const text = (data.candidates?.[0]?.content?.parts || [])
        .map((p) => p.text || "")
        .join("")
        .trim();
      if (!text) throw new Error("empty answer");
      return parseQuestions(text);
    } catch (error) {
      const status = Number(error.status);
      if (status === 400 || status === 401 || status === 403) throw error;
      continue; // 429 / 404 / 5xx / bad JSON: next model
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error("every AI model refused");
}

/**
 * Questions of a scanned PDF, read from its page pictures, each with its answer.
 *
 * @param {Buffer} buffer  the PDF bytes
 * @param {{filePath?: string, subject?: string}} options
 * @returns {Promise<{questions: Array<object>, pages: number, cached: boolean}>}
 */
/**
 * Questions of a paper that has a text layer, read by the same AI prompt.
 * The text is cut into page-sized pieces so each request stays small.
 *
 * @param {string} text  the extracted text of the paper
 * @param {{filePath?: string, subject?: string}} options
 * @returns {Promise<{questions: Array<object>, subject: string, cached: boolean}>}
 */
export async function extractExamText(text, options = {}) {
  const keys = loadKeys().filter((k) => k.provider === "gemini");
  if (!keys.length) throw new Error("no Gemini key for the page reader");
  const clean = String(text || "").trim();
  if (clean.length < 40) return { questions: [], subject: "", cached: false };

  const hash = createHash("sha1").update(clean).digest("hex").slice(0, 16);
  const cacheFile = join(CACHE_DIR, `txt-${hash}.json`);
  if (existsSync(cacheFile)) {
    const cached = JSON.parse(readFileSync(cacheFile, "utf8"));
    return { questions: cached.questions, subject: cached.subject || "", cached: true };
  }

  // A small piece keeps the reply well under the token limit; the page
  // reader used to cut a long reply in half and lose every question on it.
  const SIZE = Number(process.env.OLLIN_TEXT_CHARS || 3000);
  const chunks = [];
  let current = "";
  for (const line of clean.split(/\r?\n/)) {
    if (current.length + line.length + 1 > SIZE && current.trim()) {
      chunks.push(current);
      current = "";
    }
    current += line + "\n";
  }
  if (current.trim()) chunks.push(current);

  const questions = [];
  const seen = new Set();
  let printedSubject = "";
  // Each parallel lane starts on a different key, so the keys work at the same
  // time instead of all lanes waiting behind key one.
  let keyIndex = Number(options.keyOffset) || 0;
  for (const chunk of chunks) {
    const partFile = join(CACHE_DIR, `txt-${hash}-c${chunks.indexOf(chunk)}.json`);
    let part = existsSync(partFile) ? JSON.parse(readFileSync(partFile, "utf8")) : null;
    if (!part) {
      // A busy key answers 429 for a while: try every key three times, with a
      // pause between rounds, before the pages of this paper are given up.
      const rounds = keys.length * 3;
      for (let attempt = 0; attempt < rounds && !part; attempt++) {
        if (attempt && attempt % keys.length === 0) await new Promise((r) => setTimeout(r, 8_000));
        const key = keys[keyIndex++ % keys.length];
        try {
          const read = await readTextPages(chunk, key.key, options.subject);
          part = { subject: read.subject, questions: read.questions };
          mkdirSync(CACHE_DIR, { recursive: true });
          writeFileSync(partFile, JSON.stringify(part, null, 1));
        } catch (error) {
          if (attempt === rounds - 1) {
            console.log(
              `  ! read text of ${(options.filePath || "").split(/[\\/]/).pop()}: ${error.message.slice(0, 80)}`
            );
          }
        }
      }
    }
    if (!part) continue;
    if (!printedSubject && part.subject) printedSubject = part.subject;
    for (const q of part.questions || []) {
      const item = toParsed(q, options.subject);
      if (!item) continue;
      const key = item.question.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
      if (seen.has(key)) continue;
      seen.add(key);
      questions.push(item);
    }
  }

  // A paper that gave nothing is not cached, so a later run can try it again.
  if (questions.length) {
    mkdirSync(CACHE_DIR, { recursive: true });
    writeFileSync(cacheFile, JSON.stringify({ file: options.filePath, subject: printedSubject, questions }, null, 1));
  }
  return { questions, subject: printedSubject, cached: false };
}

export async function extractExamPages(buffer, options = {}) {
  const keys = loadKeys().filter((k) => k.provider === "gemini");
  if (!keys.length) throw new Error("no Gemini key for the scan reader");

  const hash = createHash("sha1").update(buffer).digest("hex").slice(0, 16);
  const cacheFile = join(CACHE_DIR, `${hash}.json`);
  if (existsSync(cacheFile)) {
    const cached = JSON.parse(readFileSync(cacheFile, "utf8"));
    return {
      questions: cached.questions,
      subject: cached.subject || "",
      pages: cached.pages,
      cached: true,
    };
  }

  const pdfjs = await loadPdfjs();
  const task = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    isEvalSupported: false,
    useSystemFonts: true,
    disableFontFace: true,
  });
  const doc = await task.promise;
  const questions = [];
  let printedSubject = "";
  let keyIndex = Number(options.keyOffset) || 0;
  const total = Math.min(doc.numPages, MAX_PAGES);
  try {
    // One picture per page, then a few pages per request: a request costs a
    // round trip whatever it carries, and a whole page is one picture.
    const shots = [];
    for (let p = 1; p <= total; p++) {
      const page = await doc.getPage(p);
      let images = [];
      try {
        images = await pageImages(pdfjs, page);
      } catch {
        images = [];
      }
      page.cleanup();
      if (images.length) shots.push({ n: p, buf: images[0] });
    }

    const BATCH = Number(process.env.OLLIN_OCR_BATCH || 4);
    const LANES = Number(process.env.OLLIN_OCR_LANES || 4);
    const chunks = [];
    for (let i = 0; i < shots.length; i += BATCH) chunks.push(shots.slice(i, i + BATCH));

    const parts = new Map();
    let nextChunk = 0;
    const worker = async () => {
      while (nextChunk < chunks.length) {
        const chunk = chunks[nextChunk++];
        // Each finished batch is kept, so a stopped run starts where it stopped.
        const partFile = join(CACHE_DIR, `${hash}-p${chunk[0].n}.json`);
        let part = existsSync(partFile) ? JSON.parse(readFileSync(partFile, "utf8")) : null;
        if (!part) {
          for (let attempt = 0; attempt <= keys.length && !part; attempt++) {
            const key = keys[keyIndex++ % keys.length];
            try {
              const read = await readPages(chunk.map((c) => c.buf), key.key, options.subject);
              part = { subject: read.subject, questions: read.questions };
              mkdirSync(CACHE_DIR, { recursive: true });
              writeFileSync(partFile, JSON.stringify(part, null, 1));
            } catch (error) {
              if (attempt === keys.length) {
                console.log(
                  `  ! read pages ${chunk[0].n}-${chunk[chunk.length - 1].n} of ` +
                    `${(options.filePath || "").split(/[\\/]/).pop()}: ${error.message.slice(0, 80)}`
                );
              }
            }
          }
        }
        if (part) parts.set(chunk[0].n, part);
      }
    };
    await Promise.all(Array.from({ length: Math.min(LANES, chunks.length) }, worker));

    const seen = new Set();
    for (const start of [...parts.keys()].sort((a, b) => a - b)) {
      const part = parts.get(start);
      if (!printedSubject && part.subject) printedSubject = part.subject;
      for (const q of part.questions || []) {
        const item = toParsed(q, options.subject);
        if (!item) continue;
        const key = item.question.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
        if (seen.has(key)) continue;
        seen.add(key);
        questions.push(item);
      }
    }

    mkdirSync(CACHE_DIR, { recursive: true });
    writeFileSync(
      cacheFile,
      JSON.stringify({ file: options.filePath, pages: total, subject: printedSubject, questions }, null, 1)
    );
    return { questions, subject: printedSubject, pages: total, cached: false };
  } finally {
    await Promise.resolve()
      .then(() => task.destroy())
      .catch(() => {});
  }
}
