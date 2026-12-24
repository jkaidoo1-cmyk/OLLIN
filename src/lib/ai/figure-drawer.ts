/**
 * Draws a picture for a question and checks it before it is saved.
 *
 * 1. The text model writes SVG for the requested subject.
 * 2. A second pass reviews the drawing against the request by checking numbers
 *    (arrow tails and tips, arc ends on the lines, objects resting on surfaces)
 *    and returns a corrected SVG when something is wrong.
 * 3. If the reviewer had no fix, the picture is drawn again with its problems.
 *
 * Uses the same rotating provider keys as question generation.
 */
import {
  buildFigureCheckPrompt,
  buildFigureSvgPrompt,
  ensureArrowMarkers,
  figureProblems,
  missingRequestNumbers,
  parseFigureCheck,
  sanitizeFigureSvg,
  snapArcEndpoints,
} from "./figure-svg";
import { drawInclinedPlane } from "./figure-mechanics";
import { drawMirrorReflection, drawSeriesParallelCircuit } from "./figure-physics";

const GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions";
const GROQ_MODEL = "openai/gpt-oss-20b";
const GEMINI_API_URL = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
const GEMINI_MODEL = "gemini-3.5-flash-lite";
const GEMINI_FALLBACK_MODELS = [
  "gemini-flash-latest",
  "gemini-3.5-flash",
  "gemini-3.8-flash",
  "gemini-flash-lite-latest",
];

export interface FigureDrawingOptions {
  /** The question the picture goes with; helps the model match it. */
  question?: string;
  /** Absolute epoch ms by which the drawing should be finished. */
  deadlineAt?: number;
  onUsage?: (usage: {
    keyId: string;
    inputTokens: number;
    outputTokens: number;
  }) => void | Promise<void>;
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(1_000, timeoutMs));
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

interface TextReply {
  text: string;
  usage: { inputTokens: number; outputTokens: number };
}

function callTimeout(deadlineAt?: number): number {
  return deadlineAt
    ? Math.min(30_000, Math.max(5_000, deadlineAt - Date.now()))
    : 30_000;
}

async function callGroqText(
  prompt: string,
  system: string,
  maxTokens: number,
  apiKey: string,
  deadlineAt?: number
): Promise<TextReply> {
  const response = await fetchWithTimeout(
    GROQ_API_URL,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: GROQ_MODEL,
        messages: [
          { role: "system", content: system },
          { role: "user", content: prompt },
        ],
        temperature: 0.2,
        max_tokens: maxTokens,
      }),
    },
    callTimeout(deadlineAt)
  );
  if (!response.ok) {
    throw new Error(`API Error (${response.status}): ${await response.text()}`);
  }
  const data = await response.json();
  const text = data.choices?.[0]?.message?.content;
  if (!text) throw new Error("Empty response from service.");
  return {
    text,
    usage: {
      inputTokens: data.usage?.prompt_tokens || 0,
      outputTokens: data.usage?.completion_tokens || 0,
    },
  };
}

async function callGeminiText(
  prompt: string,
  system: string,
  maxTokens: number,
  apiKey: string,
  deadlineAt?: number
): Promise<TextReply> {
  const models = [...new Set([GEMINI_MODEL, ...GEMINI_FALLBACK_MODELS])];
  let lastError: Error | null = null;

  for (const model of models) {
    try {
      const response = await fetchWithTimeout(
        GEMINI_API_URL,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            model,
            messages: [
              { role: "system", content: system },
              { role: "user", content: prompt },
            ],
            temperature: 0.2,
            max_tokens: maxTokens,
          }),
        },
        callTimeout(deadlineAt)
      );

      if (!response.ok) {
        const error = Object.assign(
          new Error(`API Error (${response.status}) ${model}: ${await response.text()}`),
          { fatal: ![404, 429, 503].includes(response.status) }
        );
        lastError = error;
        if (error.fatal) throw error;
        continue;
      }

      const data = await response.json();
      const text = data.choices?.[0]?.message?.content;
      if (!text) throw new Error("Empty response from service.");
      return {
        text,
        usage: {
          inputTokens: data.usage?.prompt_tokens || 0,
          outputTokens: data.usage?.completion_tokens || 0,
        },
      };
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      if ((error as { fatal?: boolean }).fatal) throw error;
      lastError = error;
      if (models.indexOf(model) === models.length - 1) throw error;
    }
  }
  throw lastError || new Error("Empty response from service.");
}

/** One model call, rotating keys and providers; usage is reported per call. */
async function callModel(
  prompt: string,
  system: string,
  maxTokens: number,
  options: FigureDrawingOptions
): Promise<string> {
  const { getAllKeys, tryWithRotation } = await import("./key-rotation");
  const allKeys = await getAllKeys();
  const enabledKeys = allKeys.filter((k) => k.enabled && k.key);
  if (enabledKeys.length === 0) {
    throw new Error("No service configured. Please contact your administrator.");
  }

  const providers = [...new Set(enabledKeys.map((k) => k.provider))];
  let lastError: Error | null = null;

  for (const p of providers) {
    try {
      const { result, keyId } = await tryWithRotation(async (apiKey) => {
        return p === "gemini"
          ? callGeminiText(prompt, system, maxTokens, apiKey, options.deadlineAt)
          : callGroqText(prompt, system, maxTokens, apiKey, options.deadlineAt);
      }, p);
      await options.onUsage?.({
        keyId,
        inputTokens: result.usage.inputTokens,
        outputTokens: result.usage.outputTokens,
      });
      return result.text;
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      console.error(`${p} figure drawing call failed:`, lastError.message);
    }
  }
  throw lastError || new Error("Empty response from service.");
}

function friendlyError(err: Error): Error {
  const msg = err.message.toLowerCase();
  if (msg.includes("timed out") || msg.includes("aborted") || msg.includes("timeout")) {
    return new Error("The drawing took too long. Please try again.");
  }
  if (msg.includes("fetch failed") || msg.includes("econn") || msg.includes("enotfound") || msg.includes("network")) {
    return new Error("Could not reach the drawing service from the server. Please try again in a moment.");
  }
  if (msg.includes("429") || msg.includes("rate") || msg.includes("quota") || msg.includes("limit")) {
    return new Error("The drawing service is busy right now. Please try again in a minute.");
  }
  if (msg.includes("401") || msg.includes("403") || msg.includes("authentication")) {
    return new Error("Service authentication failed. Please contact your administrator.");
  }
  return err;
}

export async function drawQuestionFigure(
  description: string,
  options: FigureDrawingOptions = {}
): Promise<{ svg: string }> {
  // Fixed-geometry pictures (inclined plane, circuits, plane-mirror rays) are
  // computed, never model-drawn.
  const exact =
    drawInclinedPlane(description) ??
    drawSeriesParallelCircuit(description) ??
    drawMirrorReflection(description);
  if (exact) return { svg: exact };

  const SVG_SYSTEM = "Output only raw SVG. No markdown, no code fences, no extra text.";
  const JSON_SYSTEM = "Output valid JSON only. No markdown.";
  const timeLeft = () => (options.deadlineAt ? options.deadlineAt - Date.now() : Infinity);

  let feedback = "";
  let drewOnce = false;
  let drawError: Error | null = null;

  // Up to three draws: a rejected reply (bad SVG or a transform) and a redraw
  // after the reviewer names problems each get a fresh attempt. A reviewer's
  // own edited SVG is never used — a correction can break what was right, so
  // the drawing model redraws with the problems stated instead.
  for (let attempt = 0; attempt < 3; attempt++) {
    // 1. Draw the picture (later attempts carry the problems found so far).
    let drawn: string | null = null;
    try {
      const raw = await callModel(
        buildFigureSvgPrompt(description, options.question, feedback),
        SVG_SYSTEM,
        3000,
        options
      );
      const cleaned = sanitizeFigureSvg(raw);
      if (cleaned) drawn = ensureArrowMarkers(snapArcEndpoints(cleaned));
      else if (/\stransform\s*=/i.test(raw)) {
        feedback = [
          feedback,
          "The drawing used transform attributes. Redraw it with NO transform, translate, rotate or scale: write a rotated block as a polygon with computed corner points, and every arrow as a plain line in page coordinates.",
        ]
          .filter(Boolean)
          .join(" ");
        continue;
      }
    } catch (err) {
      drawError = err instanceof Error ? err : new Error(String(err));
      if (!drewOnce) break; // the service itself is failing; another try won't help
    }
    if (!drawn) {
      feedback = [
        feedback,
        "The previous reply was not a usable SVG drawing. Return one SVG document using only the allowed elements, with no transform/translate/rotate/scale — write every coordinate directly in the 640x400 viewBox.",
      ]
        .filter(Boolean)
        .join(" ");
      continue;
    }
    drewOnce = true;

    // Problems a script can see for certain (labels outside the frame or on
    // top of each other) count as reviewer problems too.
    const scriptProblems = [...figureProblems(drawn), ...missingRequestNumbers(description, drawn)];

    // 2. Not enough time for the review: keep the drawing rather than fail.
    if (timeLeft() < 9_000) return { svg: drawn };

    // 3. Review it with numbers. A failed review call must not cost the picture
    //    unless the script already found a clear fault.
    let check;
    try {
      const checkRaw = await callModel(
        buildFigureCheckPrompt(description, options.question, drawn),
        JSON_SYSTEM,
        3400,
        options
      );
      check = parseFigureCheck(checkRaw);
    } catch (err) {
      console.warn(
        "[figure] review call failed, keeping the drawing:",
        err instanceof Error ? err.message : err
      );
      if (scriptProblems.length === 0) return { svg: drawn };
      check = null;
    }
    const reviewProblems = check && !check.ok ? check.problems : [];
    const problems = [...new Set([...scriptProblems, ...reviewProblems])];
    if (problems.length === 0 && (!check || check.ok)) return { svg: drawn };
    if (problems.length === 0) {
      problems.push("The drawing did not match the request.");
    }
    feedback = [feedback, `Problems found in the previous drawing: ${problems.join("; ")}`]
      .filter(Boolean)
      .join("\n");
    if (timeLeft() < 11_000) break;
  }

  if (!drewOnce && drawError) throw friendlyError(drawError);
  throw new Error("The picture did not pass its accuracy check. Please try again.");
}
