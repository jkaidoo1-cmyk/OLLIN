"use client";

import { isAnswerCorrect } from "./grading";
import { invalidateResource } from "./prefetch";
import type { Question, Quiz } from "./types";

/**
 * Quizzes kept on the device, so they can be taken with no connection.
 *
 * A copy holds the paper AND its answer key. That is what makes offline
 * marking possible: the server cannot grade a submission it never receives, so
 * the browser compares each answer with the stored key using the same rules as
 * `/api/attempts/[id]/submit` (marks-weighted, `isAnswerCorrect`).
 *
 * Results marked this way are shown immediately and, for a recorded attempt
 * (not a practice run), queued here and filed with the server — which re-grades
 * authoritatively — the next time the app is online.
 *
 * A theory answer is prose, so only the server can mark it. Such a question is
 * left out of an offline score and shown as waiting for marking; when the
 * queued attempt is filed, the server marks it with the AI and records the
 * authoritative result.
 */

const BUNDLE_PREFIX = "ollin_quiz_bundle:";
const INDEX_KEY = "ollin_quiz_bundle_index";
const PENDING_KEY = "ollin_pending_attempts";
/** A single stored paper is capped so one huge quiz cannot fill the origin. */
const MAX_BUNDLE_BYTES = 900_000;
const MAX_PENDING = 20;
/** A stored paper is reused for this long before the server is asked again. */
const BUNDLE_TTL_MS = 12 * 60 * 60 * 1000;

export interface OfflineQuizBundle {
  quiz: Quiz;
  questions: Question[];
  savedAt: string;
}

export interface PendingAttempt {
  quizId: string;
  quizCode: string;
  participantName: string;
  participantEmail: string | null;
  startedAt: string;
  submittedAt: string;
  timeTakenSeconds: number | null;
  answers: Array<{ question_id: string; selected_answer: string }>;
  score: number;
  /** Photos of written working, keyed by question id — part of the attempt. */
  answerImages?: Record<string, string>;
  /** A practice run: recorded, but never counted against the attempt limit. */
  practice?: boolean;
}

export interface OfflineGrade {
  score: number;
  correct: number;
  total: number;
  detailed: Array<{
    question: Question;
    selected: string | null;
    isCorrect: boolean;
    /** A theory answer, which only the server can mark. */
    pending?: boolean;
  }>;
}

function storage(): Storage | null {
  try {
    if (typeof window === "undefined") return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

function bundleKeys(): string[] {
  const s = storage();
  if (!s) return [];
  const keys: string[] = [];
  try {
    for (let i = 0; i < s.length; i++) {
      const key = s.key(i);
      if (key && key.startsWith(BUNDLE_PREFIX)) keys.push(key);
    }
  } catch {
    /* storage blocked */
  }
  return keys;
}

/**
 * A small list of what is stored: quiz id, share code and save time.
 *
 * Without it, finding the oldest paper or the paper behind a share code meant
 * reading and parsing every stored bundle. That is megabytes of JSON on the
 * page thread, and it froze the screen once the list grew.
 */
interface BundleIndexEntry {
  id: string;
  code: string;
  savedAt: string;
}

function readIndex(): BundleIndexEntry[] {
  const s = storage();
  if (!s) return [];
  try {
    const parsed = JSON.parse(s.getItem(INDEX_KEY) || "[]");
    return Array.isArray(parsed) ? (parsed as BundleIndexEntry[]).filter((e) => e && e.id) : [];
  } catch {
    return [];
  }
}

function writeIndex(entries: BundleIndexEntry[]): void {
  const s = storage();
  if (!s) return;
  try {
    s.setItem(INDEX_KEY, JSON.stringify(entries));
  } catch {
    /* the index is a shortcut, not the data */
  }
}

function indexUpsert(entry: BundleIndexEntry): void {
  writeIndex([...readIndex().filter((e) => e.id !== entry.id), entry]);
}

function indexRemove(id: string): void {
  writeIndex(readIndex().filter((e) => e.id !== id));
}

function readBundle(key: string): OfflineQuizBundle | null {
  const s = storage();
  if (!s) return null;
  try {
    const raw = s.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as OfflineQuizBundle | null;
    if (!parsed?.quiz || !Array.isArray(parsed.questions) || parsed.questions.length === 0) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Keep a paper on this device. Returns false when it could not be stored
 * (storage blocked, full, or the payload is too large to be worth keeping).
 */
export function saveQuizBundle(bundle: OfflineQuizBundle): boolean {
  const s = storage();
  if (!s || !bundle?.quiz?.id || !Array.isArray(bundle.questions) || bundle.questions.length === 0) {
    return false;
  }
  const payload = JSON.stringify(bundle);
  if (payload.length > MAX_BUNDLE_BYTES) return false;

  const key = BUNDLE_PREFIX + bundle.quiz.id;
  const entry: BundleIndexEntry = {
    id: bundle.quiz.id,
    code: bundle.quiz.share_code || "",
    savedAt: bundle.savedAt || new Date().toISOString(),
  };

  try {
    s.setItem(key, payload);
    indexUpsert(entry);
    return true;
  } catch {
    // Quota: no fixed number of papers suits every phone, so make room by
    // dropping the oldest saved papers one at a time until this one fits.
    // The index gives the age without reading a single bundle.
    const byAge = readIndex()
      .filter((e) => e.id !== bundle.quiz.id)
      .sort((a, b) => (Date.parse(a.savedAt) || 0) - (Date.parse(b.savedAt) || 0));
    for (const old of byAge) {
      try {
        s.removeItem(BUNDLE_PREFIX + old.id);
        indexRemove(old.id);
      } catch {
        /* already gone */
      }
      try {
        s.setItem(key, payload);
        indexUpsert(entry);
        return true;
      } catch {
        /* still full — drop the next oldest */
      }
    }
    // Papers stored before the index existed are not listed above. Drop them
    // by key, which needs no parsing, and try once more.
    for (const orphan of bundleKeys()) {
      if (orphan === key) continue;
      try {
        s.removeItem(orphan);
        s.setItem(key, payload);
        indexUpsert(entry);
        return true;
      } catch {
        /* keep dropping */
      }
    }
    return false;
  }
}

function normaliseCode(code: string): string {
  return String(code || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
}

/** The saved copy of a quiz, looked up by share code. */
export function getQuizBundleByCode(code: string): OfflineQuizBundle | null {
  const wanted = normaliseCode(code);
  if (!wanted) return null;
  const hit = readIndex().find((e) => normaliseCode(e.code) === wanted);
  if (hit) {
    const bundle = readBundle(BUNDLE_PREFIX + hit.id);
    if (bundle) return bundle;
  }
  // A paper stored before the index existed: read the bundles once and list it.
  for (const key of bundleKeys()) {
    const bundle = readBundle(key);
    if (bundle && normaliseCode(bundle.quiz.share_code) === wanted) {
      indexUpsert({
        id: bundle.quiz.id,
        code: bundle.quiz.share_code || "",
        savedAt: bundle.savedAt || new Date().toISOString(),
      });
      return bundle;
    }
  }
  return null;
}

/** The saved copy of a quiz, looked up by quiz id. */
export function getQuizBundleById(id: string): OfflineQuizBundle | null {
  if (!id) return null;
  return readBundle(BUNDLE_PREFIX + id);
}

/**
 * Ask the server for the paper WITH its answer key and store it. Signed-in
 * students only (the endpoint refuses anonymous callers), so this is a no-op
 * for guests and while offline.
 */
export async function fetchAndSaveQuizBundle(code: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return false;
  // A paper saved in the last half day is still current. Asking again for every
  // listed quiz on every visit kept the phone busy for no gain.
  const stored = getQuizBundleByCode(code);
  if (stored && Date.now() - (Date.parse(stored.savedAt) || 0) < BUNDLE_TTL_MS) return false;
  const url = `/api/quizzes/${encodeURIComponent(code)}?include=offline`;
  try {
    for (let tryNo = 0; tryNo < 2; tryNo++) {
      const res = await fetch(url);
      // The server limits how many papers one device may save per minute.
      // A long study list can reach that limit, so wait as told and try once
      // more instead of dropping the rest of the list.
      if (res.status === 429 && tryNo === 0) {
        const retryAfter = Number(res.headers.get("Retry-After")) || 5;
        const waitMs = Math.min(30_000, Math.max(1, retryAfter) * 1000);
        await new Promise((resolve) => setTimeout(resolve, waitMs));
        continue;
      }
      if (!res.ok) return false;
      const data = await res.json();
      if (!data?.quiz || data.quiz.status === "draft" || !Array.isArray(data.questions) || !data.questions.length) {
        return false;
      }
      return saveQuizBundle({
        quiz: data.quiz,
        questions: data.questions,
        savedAt: new Date().toISOString(),
      });
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Ask the service worker to keep this quiz's screen too, so opening the link
 * offline reaches a real page rather than the offline notice.
 */
export function warmQuizPage(code: string): void {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  navigator.serviceWorker.ready
    .then((registration) => {
      const worker = registration.active || navigator.serviceWorker.controller;
      worker?.postMessage({ type: "warm-quiz-page", code });
    })
    .catch(() => { /* no worker (dev server, unsupported browser) */ });
}

/**
 * Mark a paper on this device. Mirrors the server: each question is worth its
 * own marks, the score is marks earned over marks available, and a question
 * left blank is wrong — except a theory question, whose prose the server marks
 * with the AI once the queued attempt arrives. Those are reported as pending and
 * left out of the score rather than counted wrong.
 */
export function gradeOffline(questions: Question[], answers: Record<string, string>): OfflineGrade {
  let marksEarned = 0;
  let marksTotal = 0;
  let correct = 0;
  let marked = 0;

  const detailed = questions.map((question) => {
    const selected = answers[question.id] ?? "";
    if (question.question_type === "theory") {
      return { question, selected: selected || null, isCorrect: false, pending: true };
    }
    const options = Array.isArray(question.options) ? question.options.map(String) : [];
    const isCorrect =
      selected.trim().length > 0 &&
      isAnswerCorrect(
        selected.trim().toLowerCase(),
        String(question.correct_answer ?? "").trim().toLowerCase(),
        options
      );
    const marks = Number(question.marks) || 1;
    marked += 1;
    marksTotal += marks;
    if (isCorrect) {
      marksEarned += marks;
      correct += 1;
    }
    return { question, selected: selected || null, isCorrect };
  });

  return {
    score: marksTotal > 0 ? Math.round((marksEarned / marksTotal) * 100) : 0,
    correct,
    total: marked,
    detailed,
  };
}

// ─── Attempts marked offline but not yet filed ───────────

function readPending(): PendingAttempt[] {
  const s = storage();
  if (!s) return [];
  try {
    const parsed = JSON.parse(s.getItem(PENDING_KEY) || "[]");
    return Array.isArray(parsed) ? (parsed as PendingAttempt[]) : [];
  } catch {
    return [];
  }
}

function writePending(items: PendingAttempt[]): void {
  const s = storage();
  if (!s) return;
  try {
    s.setItem(PENDING_KEY, JSON.stringify(items.slice(-MAX_PENDING)));
  } catch {
    /* storage full — the result is still on screen */
  }
}

/** Keep an offline result so it can be filed once there is a connection. */
export function queuePendingAttempt(entry: PendingAttempt): void {
  if (!entry?.quizId) return;
  writePending([...readPending(), entry]);
}

export function pendingAttempts(): PendingAttempt[] {
  return readPending();
}

/**
 * Post every queued result to the server, which re-grades and records it.
 * Network failures keep the entry for the next attempt; a refusal (already
 * taken, quiz closed, time up) is final and the entry is dropped — retrying it
 * would only fail again.
 */
export async function flushPendingAttempts(): Promise<number> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return 0;
  const queue = readPending();
  if (queue.length === 0) return 0;

  let filed = 0;
  const remaining: PendingAttempt[] = [];

  for (const item of queue) {
    try {
      const join = await fetch("/api/attempts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          quiz_id: item.quizId,
          participant_name: item.participantName,
          status: "in_progress",
          practice: item.practice === true || undefined,
        }),
      });
      if (!join.ok) {
        if (join.status >= 400 && join.status < 500) continue; // refused for good
        remaining.push(item);
        continue;
      }
      const joined = (await join.json().catch(() => null)) as { attempt?: { id?: string } } | null;
      const attemptId = joined?.attempt?.id;
      if (!attemptId) {
        remaining.push(item);
        continue;
      }

      const res = await fetch(`/api/attempts/${encodeURIComponent(attemptId)}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          quiz_id: item.quizId,
          participant_name: item.participantName,
          participant_email: item.participantEmail ?? null,
          time_taken_seconds: item.timeTakenSeconds,
          started_at: item.startedAt,
          submitted_at: item.submittedAt,
          answers: item.answers,
          answer_images: item.answerImages,
          practice: item.practice === true || undefined,
        }),
      });
      if (res.ok) {
        filed += 1;
        continue;
      }
      if (res.status >= 400 && res.status < 500) continue; // refused for good
      remaining.push(item);
    } catch {
      remaining.push(item); // still offline
    }
  }

  writePending(remaining);
  if (filed > 0) {
    try {
      invalidateResource("my-attempts");
    } catch {
      /* not fatal */
    }
  }
  return filed;
}

/** Forget every stored paper and queued result (login, logout, device change). */
export function clearOfflineQuizData(): void {
  const s = storage();
  if (!s) return;
  for (const key of bundleKeys()) {
    try {
      s.removeItem(key);
    } catch {
      /* ignore */
    }
  }
  try {
    s.removeItem(PENDING_KEY);
    s.removeItem(INDEX_KEY);
  } catch {
    /* ignore */
  }
}
