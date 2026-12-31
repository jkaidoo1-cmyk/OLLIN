/**
 * Unified Data Access Layer
 *
 * Works in local mode or Supabase mode.
 * Accepts a `local` flag so server-side API routes can pass it explicitly.
 * Client-side code can call without the flag (defaults to checking localStorage).
 */

import {
  Quiz,
  Question,
  QuizAttempt,
  AttemptAnswer,
  QuizStats,
  Course,
  Program,
} from "./types";
import {
  isLocalMode,
  getLocalQuizByCode,
  getLocalQuizById,
  getLocalQuizzes,
  getLocalQuestions,
  getLocalAttempts,
  addLocalQuiz,
  getLocalUser,
} from "./local";
import {
  serverGetLocalQuizByCode,
  serverGetLocalQuizById,
  serverGetLocalQuizzes,
  serverGetLocalQuestions,
  serverGetLocalAttempts,
  serverGetLocalCourses,
  serverGetLocalCourseById,
  serverGetLocalPrograms,
  serverGetLocalProgramById,
} from "./server-local";
import { generateQuizCode } from "./utils";
import { normalizeShareCode, shareCodeCandidates } from "./share-code";
import { readFileSync, existsSync } from "fs";
import { join } from "path";
import { writeJsonFileSafe, updateJsonFile } from "./safe-json-file";

// Server-side file persistence for local data
function getServerQuizzesPath() {
  return join(process.cwd(), ".ollin-quizzes.json");
}

function getServerQuestionsPath() {
  return join(process.cwd(), ".ollin-questions.json");
}

function getServerAttemptsPath() {
  return join(process.cwd(), ".ollin-attempts.json");
}

export function readServerQuizzes(): Quiz[] {
  const path = getServerQuizzesPath();
  if (existsSync(path)) {
    try { return JSON.parse(readFileSync(path, "utf-8")); } catch { /* ignore */ }
  }
  return [];
}

export function writeServerQuizzes(quizzes: Quiz[]) {
  try {
    writeJsonFileSafe(getServerQuizzesPath(), quizzes);
  } catch { /* read-only fs (Vercel) — Supabase is the persistent store */ }
}

export function readServerQuestions(): Question[] {
  const path = getServerQuestionsPath();
  if (existsSync(path)) {
    try { return JSON.parse(readFileSync(path, "utf-8")); } catch { /* ignore */ }
  }
  return [];
}

export function writeServerQuestions(questions: Question[]) {
  try {
    writeJsonFileSafe(getServerQuestionsPath(), questions);
  } catch { /* read-only fs (Vercel) */ }
}

export function readServerAttempts(): QuizAttempt[] {
  const path = getServerAttemptsPath();
  if (existsSync(path)) {
    try { return JSON.parse(readFileSync(path, "utf-8")); } catch { /* ignore */ }
  }
  return [];
}

export function writeServerAttempts(attempts: QuizAttempt[]) {
  try {
    writeJsonFileSafe(getServerAttemptsPath(), attempts);
  } catch { /* read-only fs (Vercel) */ }
}

/** Locked read-modify-write of the attempts file, so two saves at once do not drop each other's changes. */
export function updateServerAttempts(mutate: (attempts: QuizAttempt[]) => QuizAttempt[]): void {
  try {
    updateJsonFile(getServerAttemptsPath(), [], mutate);
  } catch { /* read-only fs (Vercel) or damaged file */ }
}

// ─── Helpers ───────────────────────────────────────────

const isServer = typeof window === "undefined";

function checkLocal(local?: boolean): boolean {
  if (local !== undefined) return local;
  if (isServer) return false; // server routes must pass local flag explicitly
  return isLocalMode();
}

async function getServerSupabase() {
  const { createClient } = await import("@/lib/supabase/server");
  const client = await createClient();
  if (!client) {
    // No Supabase configured — every server path should be treated as
    // file-backed local storage rather than crashing with null.auth.
    throw new Error("NO_BACKEND");
  }
  return client;
}

// ─── Quiz Operations ───────────────────────────────────

export async function createQuiz(
  input: {
    title: string;
    description?: string;
    course_id?: string;
    time_limit_minutes?: number | null;
    max_attempts?: number;
    show_answers_after?: "after_each" | "after_completion" | "never";
    shuffle_questions?: boolean;
    passing_score?: number;
    questions: Array<{
      type: string;
      question: string;
      options?: string[];
      correctAnswer: string;
      answerKey?: string;
      explanation: string;
      topic?: string;
      difficulty?: string;
    }>;
  },
  local?: boolean
): Promise<{ quiz: Quiz; code: string }> {
  const shareCode = generateQuizCode();
  const isLocal = checkLocal(local);

  if (isLocal) {
    // getLocalUser lives in a "use client" module — calling it from the server
    // throws. On the server the creator is resolved by the route (or stays
    // anonymous); only browser callers read the localStorage user.
    const user = isServer ? null : getLocalUser();
    const quiz: Quiz = {
      id: `local-quiz-${Date.now()}`,
      host_id: user?.id || "anonymous",
      title: input.title,
      description: input.description || null,
      share_code: shareCode,
      time_limit_minutes: input.time_limit_minutes || null,
      max_attempts: input.max_attempts || 1,
      show_answers_after: input.show_answers_after || "after_completion",
      shuffle_questions: input.shuffle_questions ?? true,
      shuffle_options: true,
      passing_score: input.passing_score || 60,
      starts_at: null,
      ends_at: null,
      status: "published",
      course_id: input.course_id || null,
      material_id: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    if (isServer) {
      // Server-side: persist quiz + questions to file
      const quizzes = readServerQuizzes();
      quizzes.unshift(quiz);
      writeServerQuizzes(quizzes);
      // Persist questions
      if (input.questions.length > 0) {
        const serverQuestions: Question[] = input.questions.map((q, idx) => ({
          id: `q-${Date.now()}-${idx}`,
          quiz_id: quiz.id,
          question_text: q.question,
          question_type: q.type as Question["question_type"],
          options: q.options || null,
          correct_answer: q.correctAnswer,
          explanation: q.explanation,
          topic: q.topic || null,
          difficulty: (q.difficulty || "medium") as "easy" | "medium" | "hard",
          marks: 1,
          order_index: idx,
          created_at: new Date().toISOString(),
          figure: (q as { figure?: Question["figure"] }).figure ?? null,
          preamble: (q as { preamble?: string | null }).preamble ?? null,
          // Exam extraction carries the exact option text as answer_key —
          // the correct answers are stored as an index, so this preserves
          // the ground truth for grading and the post-quiz answer key.
          answer_key: q.answerKey || null,
        }));
        const allQuestions = readServerQuestions();
        allQuestions.push(...serverQuestions);
        writeServerQuestions(allQuestions);
      }
    } else {
      addLocalQuiz(quiz);
    }
    return { quiz, code: shareCode };
  }

  // Try Supabase first
  let quiz: Quiz | null = null;
  let supabaseClient: Awaited<ReturnType<typeof getServerSupabase>> | null = null;
  try {
    supabaseClient = await getServerSupabase();
    const { data: userData } = await supabaseClient.auth.getUser();
    if (!userData.user) throw new Error("Not authenticated");

    const { data, error } = await supabaseClient
      .from("quizzes")
      .insert({
        host_id: userData.user.id,
        title: input.title,
        description: input.description || null,
        share_code: shareCode,
        time_limit_minutes: input.time_limit_minutes || null,
        max_attempts: input.max_attempts || 1,
        show_answers_after: input.show_answers_after || "after_completion",
        shuffle_questions: input.shuffle_questions ?? true,
        shuffle_options: true,
        passing_score: input.passing_score || 60,
        course_id: input.course_id || null,
        status: "published",
      })
      .select()
      .single();

    if (error) throw error;
    quiz = data;
  } catch { /* Supabase failed — the file fallback below handles it */ }

  // Insert questions if we got a quiz from Supabase
  if (quiz && supabaseClient && input.questions.length > 0) {
    try {
      const questionInserts = input.questions.map((q, idx) => ({
        quiz_id: quiz!.id,
        question_text: q.question,
        question_type: q.type,
        options: q.options || null,
        correct_answer: q.correctAnswer,
        explanation: q.explanation,
        topic: q.topic || null,
        difficulty: (q.difficulty || "medium") as "easy" | "medium" | "hard",
        marks: 1,
        order_index: idx,
        figure: (q as { figure?: Question["figure"] }).figure ?? null,
        preamble: (q as { preamble?: string | null }).preamble ?? null,
      }));

      await supabaseClient
        .from("questions")
        .insert(questionInserts);
    } catch { /* question insert failed — the quiz itself is saved */ }
  }

  // If Supabase failed at any point, fall back to local file
  if (!quiz) {
    const quizzes = readServerQuizzes();
    const localQuiz: Quiz = {
      id: `local-quiz-${Date.now()}`,
      host_id: "anonymous",
      title: input.title,
      description: input.description || null,
      share_code: shareCode,
      time_limit_minutes: input.time_limit_minutes || null,
      max_attempts: input.max_attempts || 1,
      show_answers_after: input.show_answers_after || "after_completion",
      shuffle_questions: input.shuffle_questions ?? true,
      shuffle_options: true,
      passing_score: input.passing_score || 60,
      starts_at: null,
      ends_at: null,
      status: "published",
      course_id: input.course_id || null,
      material_id: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    quizzes.unshift(localQuiz);
    writeServerQuizzes(quizzes);

    if (input.questions.length > 0) {
      const serverQuestions: Question[] = input.questions.map((q, idx) => ({
        id: `q-${Date.now()}-${idx}`,
        quiz_id: localQuiz.id,
        question_text: q.question,
        question_type: q.type as Question["question_type"],
        options: q.options || null,
        correct_answer: q.correctAnswer,
        explanation: q.explanation,
        topic: q.topic || null,
        difficulty: (q.difficulty || "medium") as "easy" | "medium" | "hard",
        marks: 1,
        order_index: idx,
        created_at: new Date().toISOString(),
        // Exam extraction carries the exact option text as answer_key.
        answer_key: q.answerKey || null,
      }));
      const allQuestions = readServerQuestions();
      allQuestions.push(...serverQuestions);
      writeServerQuestions(allQuestions);
    }

    quiz = localQuiz;
  }

  return { quiz, code: shareCode };
}

export async function getQuizByCode(
  code: string,
  local?: boolean
): Promise<Quiz | null> {
  // Codes are matched in normalized form (alphanumerics only, uppercase) so
  // "cez772", "CEZ-772", and " cez-772 " all find the same quiz.
  const norm = normalizeShareCode(code);

  if (checkLocal(local)) {
    if (isServer) {
      // Check file first (student-created quizzes), then hardcoded defaults
      const fileQuizzes = readServerQuizzes();
      const fromFile = fileQuizzes.find(
        (q) => (q.share_code || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase() === norm
      );
      if (fromFile) return fromFile;
      return serverGetLocalQuizByCode(code) || null;
    }
    return getLocalQuizByCode(code) || null;
  }

  let supabase;
  try {
    supabase = await getServerSupabase();
  } catch {
    // No Supabase configured (or unreachable) — file-backed server mode is
    // the store. Without this, joining throws NO_BACKEND on deployments
    // like Vercel where only the built-in seed and files exist.
    return serverGetLocalQuizByCode(code) || null;
  }
  // Indexed lookup on the stored code: typed form, dashless form, and a dash
  // at every split point. Stored codes keep their dash ("CEZ-772"), so the old
  // exact match missed and every lookup read the whole quizzes table.
  const { data: matches, error } = await supabase
    .from("quizzes")
    .select("*")
    .in("share_code", shareCodeCandidates(code))
    .limit(1);
  if (!error && matches && matches.length > 0) return matches[0];

  if (norm) {
    // Still no match — fall back to a normalized comparison. Page through
    // every quiz, because one Supabase read stops at 1000 rows.
    const { readAllPages } = await import("./supabase-paged");
    const { data: all } = await readAllPages<Quiz>((from, to) =>
      supabase.from("quizzes").select("*").order("id", { ascending: true }).range(from, to)
    );
    const match = (all || []).find(
      (q) => normalizeShareCode(q.share_code) === norm
    );
    if (match) return match;
  }

  return null;
}

/**
 * Look a quiz up with the service role, bypassing row-level security.
 *
 * Necessary wherever authentication is the app's own session cookie rather
 * than a Supabase session: the cookie-scoped client is anonymous to Postgres,
 * so a host's own quiz reads as "not found".
 */
export async function getQuizByIdAsAdmin(id: string): Promise<Quiz | null> {
  try {
    const { createAdminClient } = await import("@/lib/supabase/server");
    const admin = await createAdminClient();
    if (!admin) return null;
    const { data, error } = await admin
      .from("quizzes")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (error) return null;
    return data as Quiz | null;
  } catch {
    return null;
  }
}

export async function getQuizById(
  id: string,
  local?: boolean
): Promise<Quiz | null> {
  if (checkLocal(local)) {
    if (isServer) {
      const fileQuizzes = readServerQuizzes();
      const fromFile = fileQuizzes.find((q) => q.id === id);
      if (fromFile) return fromFile;
      return serverGetLocalQuizById(id) || null;
    }
    return getLocalQuizById(id) || null;
  }

  const supabase = await getServerSupabase();
  const { data, error } = await supabase
    .from("quizzes")
    .select("*")
    .eq("id", id)
    .single();

  if (error) return null;
  return data;
}

export async function getUserQuizzes(
  local?: boolean
): Promise<Quiz[]> {
  if (checkLocal(local)) {
    if (isServer) {
      // Return hardcoded defaults + file-stored quizzes
      const fileQuizzes = readServerQuizzes();
      const ids = new Set(fileQuizzes.map((q) => q.id));
      const defaults = serverGetLocalQuizzes().filter((q) => !ids.has(q.id));
      return [...fileQuizzes, ...defaults];
    }
    return getLocalQuizzes();
  }

  const supabase = await getServerSupabase();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return [];

  const { data, error } = await supabase
    .from("quizzes")
    .select("*")
    .eq("host_id", userData.user.id)
    .order("created_at", { ascending: false });

  if (error) return [];
  return data || [];
}

export async function deleteQuiz(
  id: string,
  local?: boolean
): Promise<void> {
  if (checkLocal(local)) {
    if (isServer) {
      const quizzes = readServerQuizzes().filter((q) => q.id !== id);
      writeServerQuizzes(quizzes);
      // Also delete associated questions to prevent orphaned data
      const questions = readServerQuestions().filter((q) => q.quiz_id !== id);
      writeServerQuestions(questions);
      return;
    }
    const quizzes = getLocalQuizzes().filter((q) => q.id !== id);
    localStorage.setItem("ollin_local_quizzes", JSON.stringify(quizzes));
    return;
  }

  // Service role, not the cookie-scoped client: this app's login is a signed
  // session cookie, so Supabase sees an anonymous request and row-level
  // security hides the quiz — a delete "succeeds" having matched nothing.
  const { createAdminClient } = await import("@/lib/supabase/server");
  const supabase = await createAdminClient();
  if (!supabase) throw new Error("NO_BACKEND");

  // Try the quiz row first: most quizzes have no attempts, so this is a single
  // round trip. Only a foreign-key rejection means children still reference
  // it, and then they are cleared and the delete retried. The old order always
  // paid for five sequential calls, which on a slow link looked like a hang.
  const removeChildren = async () => {
    const { data: attempts } = await supabase
      .from("quiz_attempts")
      .select("id")
      .eq("quiz_id", id);
    const attemptIds = (attempts || []).map((a: { id: string }) => a.id);
    if (attemptIds.length > 0) {
      await supabase.from("attempt_answers").delete().in("attempt_id", attemptIds);
      await supabase.from("quiz_attempts").delete().eq("quiz_id", id);
    }
    // Optional tables — a deployment without them is not a delete failure.
    await supabase.from("questions").delete().eq("quiz_id", id);
    await supabase.from("saved_quizzes").delete().eq("quiz_id", id);
  };

  const { error } = await supabase.from("quizzes").delete().eq("id", id);
  if (!error) return;

  const blockedByChildren = error.code === "23503" || /foreign key/i.test(error.message || "");
  if (!blockedByChildren) throw new Error(error.message);

  await removeChildren();
  const retry = await supabase.from("quizzes").delete().eq("id", id);
  if (retry.error) throw new Error(retry.error.message);
}

// ─── Question Operations ───────────────────────────────

export async function getQuizQuestions(
  quizId: string,
  local?: boolean
): Promise<Question[]> {
  if (checkLocal(local)) {
    if (isServer) {
      // Check server file first, then hardcoded defaults
      const fileQuestions = readServerQuestions().filter((q) => q.quiz_id === quizId);
      if (fileQuestions.length > 0) return fileQuestions;
      return serverGetLocalQuestions(quizId);
    }
    return getLocalQuestions(quizId);
  }

  let supabase;
  try {
    supabase = await getServerSupabase();
  } catch {
    // No Supabase — file-backed server mode (includes the built-in test quiz).
    return readServerQuestions().filter((q) => q.quiz_id === quizId).length > 0
      ? readServerQuestions().filter((q) => q.quiz_id === quizId)
      : serverGetLocalQuestions(quizId);
  }
  const { data, error } = await supabase
    .from("questions")
    .select("*")
    .eq("quiz_id", quizId)
    .order("order_index", { ascending: true });

  // On error, fall through to the fallbacks below instead of returning [] —
  // an empty set would silently grade every answer wrong.
  if (!error && data && data.length > 0) return data;
  // Supabase errored or had no questions for this quiz — fall back to the
  // built-in server-local quiz bank (e.g. TST-101) and the server file store.
  const fileQuestions = readServerQuestions().filter((q) => q.quiz_id === quizId);
  if (fileQuestions.length > 0) return fileQuestions;
  return serverGetLocalQuestions(quizId);
}

// ─── Attempt Operations ────────────────────────────────

export async function startAttempt(
  quizId: string,
  participantName?: string,
  local?: boolean
): Promise<QuizAttempt> {
  if (checkLocal(local)) {
    const quiz = isServer ? serverGetLocalQuizById(quizId) : getLocalQuizById(quizId);
    const questions = isServer ? serverGetLocalQuestions(quizId) : getLocalQuestions(quizId);
    const attempt: QuizAttempt = {
      id: `local-att-${Date.now()}`,
      quiz_id: quizId,
      participant_id: null,
      participant_name: participantName || "Local Student",
      started_at: new Date().toISOString(),
      completed_at: null,
      time_taken_seconds: null,
      total_questions: questions.length || quiz?.time_limit_minutes || 0,
      correct_answers: 0,
      score_percentage: 0,
      marks_earned: 0,
      marks_total: 0,
      status: "in_progress",
      created_at: new Date().toISOString(),
    };
    return attempt;
  }

  const supabase = await getServerSupabase();
  const { data: userData } = await supabase.auth.getUser();
  const questions = await getQuizQuestions(quizId, false);

  const { data, error } = await supabase
    .from("quiz_attempts")
    .insert({
      quiz_id: quizId,
      participant_id: userData.user?.id || null,
      participant_name: participantName || null,
      total_questions: questions.length,
      status: "in_progress",
    })
    .select()
    .single();

  if (error) throw error;
  return data;
}

/** Resolve which quiz an attempt belongs to (for grading + window checks). */
export async function getAttemptQuizId(attemptId: string, local?: boolean): Promise<string | null> {
  if (checkLocal(local)) {
    // Local attempts encode nothing — return null; grading falls back to empty set.
    const attempts = isServer ? readServerAttempts() : [];
    const found = attempts.find((a) => a.id === attemptId);
    return found?.quiz_id ?? null;
  }
  const supabase = await getServerSupabase();
  const { data } = await supabase
    .from("quiz_attempts")
    .select("quiz_id")
    .eq("id", attemptId)
    .single();
  return data?.quiz_id ?? null;
}

export async function saveAnswer(
  attemptId: string,
  questionId: string,
  selectedAnswer: string,
  isCorrect: boolean,
  marksAwarded: number,
  local?: boolean
): Promise<void> {
  if (checkLocal(local)) return;

  // This runs from API routes only: use the admin client so autosaves bypass
  // RLS — the anon client has no auth session on the server and its writes
  // are silently rejected. Admin key is server-only, so a browser caller
  // simply gets null and falls back to the anon client.
  const { createAdminClient } = await import("@/lib/supabase/server");
  const supabase = (await createAdminClient()) || (await getServerSupabase());
  await supabase.from("attempt_answers").upsert(
    {
      attempt_id: attemptId,
      question_id: questionId,
      selected_answer: selectedAnswer,
      is_correct: isCorrect,
      marks_awarded: marksAwarded,
    },
    { onConflict: "attempt_id,question_id" }
  );
}

export async function submitAttempt(
  attemptId: string,
  answers: Array<{
    question_id: string;
    selected_answer: string;
    is_correct?: boolean;
    marks_awarded?: number;
  }>,
  local?: boolean,
  quizIdHint?: string | null,
  meta?: { participant_name?: string | null; participant_email?: string | null; time_taken_seconds?: number | null }
): Promise<QuizAttempt> {
  // ── Server-side grading ─────────────────────────────────
  // Correctness and marks are computed HERE from the stored questions.
  // Client-sent is_correct/marks_awarded are ignored so participants can't
  // grade their own submissions.
  const gradeAnswers = async (): Promise<{
    graded: Array<{ question_id: string; selected_answer: string; is_correct: boolean; marks_awarded: number }>;
    marksTotal: number;
  }> => {
    const quizId = quizIdHint || (await getAttemptQuizId(attemptId, local)) || "";
    const allQuestions = await getQuizQuestions(quizId, local);
    const { isAnswerCorrect } = await import("@/lib/grading");
    const submitted = new Map(answers.map((a) => [String(a.question_id), String(a.selected_answer ?? "")]));
    // Grade every question in the quiz (not only the answered ones) and use the
    // same option-aware comparison as the submit route, so an omitted question
    // counts as wrong instead of shrinking the denominator.
    const graded = allQuestions.map((q) => {
      const has = submitted.has(q.id);
      const selected = has ? submitted.get(q.id)! : "";
      const options = Array.isArray(q.options) ? (q.options as unknown[]).map(String) : [];
      const isCorrect =
        has && isAnswerCorrect(selected, String(q.correct_answer ?? ""), options);
      return {
        question_id: q.id,
        selected_answer: selected,
        is_correct: isCorrect,
        marks_awarded: isCorrect ? (q.marks ?? 1) : 0,
      };
    });
    const marksTotal = allQuestions.reduce((s, q) => s + (Number(q.marks) || 1), 0);
    return { graded, marksTotal };
  };

  if (checkLocal(local)) {
    const { graded, marksTotal } = await gradeAnswers();
    const correct = graded.filter((a) => a.is_correct).length;
    const total = graded.length;
    // Keep the selections for question-by-question review (My attempts and
    // the review endpoint read this record).
    const answersRecord: Record<string, string> = {};
    for (const a of graded) answersRecord[a.question_id] = a.selected_answer;
    const attempt: QuizAttempt = {
      id: attemptId,
      quiz_id: quizIdHint || "",
      participant_id: null,
      participant_email: meta?.participant_email || null,
      participant_name: meta?.participant_name || "Anonymous",
      started_at: new Date(Date.now() - (meta?.time_taken_seconds || 600) * 1000).toISOString(),
      completed_at: new Date().toISOString(),
      time_taken_seconds: meta?.time_taken_seconds ?? 600,
      total_questions: total,
      correct_answers: correct,
      score_percentage: total > 0 ? Math.round((correct / total) * 100) : 0,
      marks_earned: graded.reduce((s, a) => s + a.marks_awarded, 0),
      marks_total: marksTotal,
      status: "completed",
      created_at: new Date().toISOString(),
      answers: answersRecord,
    } as QuizAttempt & { answers?: Record<string, string> };
    // Persist so the attempt counts toward leaderboards and analytics —
    // previously graded attempts were returned but never stored. Replace any
    // in_progress placeholder with the same id instead of appending a twin.
    updateServerAttempts((all) => {
      const idx = all.findIndex((a) => a.id === attemptId);
      if (idx >= 0) all[idx] = attempt;
      else all.push(attempt);
      return all;
    });
    return attempt;
  }

  // Always use admin client for Supabase writes — the anon client can't
  // bypass RLS, so attempt_answers inserts and quiz_attempts updates fail
  // for unauthenticated requests.
  const { createAdminClient } = await import("@/lib/supabase/server");
  const supabase = await createAdminClient();
  if (!supabase) throw new Error("Supabase unavailable");

  const { graded, marksTotal } = await gradeAnswers();

  // Save all answers (graded server-side)
  if (graded && graded.length > 0) {
    const answerInserts = graded.map((a) => ({
      attempt_id: attemptId,
      question_id: a.question_id,
      selected_answer: a.selected_answer,
      is_correct: a.is_correct,
      marks_awarded: a.marks_awarded,
    }));
    await supabase.from("attempt_answers").upsert(answerInserts, {
      onConflict: "attempt_id,question_id",
    });
  }

  const { data: existing } = await supabase
    .from("quiz_attempts")
    .select("started_at")
    .eq("id", attemptId)
    .single();
  const startedMs = existing?.started_at ? new Date(existing.started_at).getTime() : null;
  const elapsedSeconds =
    meta?.time_taken_seconds ??
    (startedMs ? Math.max(0, Math.round((Date.now() - startedMs) / 1000)) : null);

  const correct = graded.filter((a) => a.is_correct).length;
  const total = graded.length;
  const marksEarned = graded.reduce((s, a) => s + a.marks_awarded, 0);

  const { data, error } = await supabase
    .from("quiz_attempts")
    .update({
      completed_at: new Date().toISOString(),
      time_taken_seconds: elapsedSeconds,
      correct_answers: correct,
      score_percentage: total > 0 ? Math.round((correct / total) * 100) : 0,
      marks_earned: marksEarned,
      marks_total: marksTotal,
      status: "completed",
    })
    .eq("id", attemptId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function getAttemptAnswers(
  attemptId: string,
  local?: boolean
): Promise<AttemptAnswer[]> {
  if (checkLocal(local)) return [];

  const supabase = await getServerSupabase();
  const { data, error } = await supabase
    .from("attempt_answers")
    .select("*")
    .eq("attempt_id", attemptId);

  if (error) return [];
  return data || [];
}

export async function getQuizAttempts(
  quizId: string,
  local?: boolean
): Promise<QuizAttempt[]> {
  if (checkLocal(local)) {
    return isServer ? serverGetLocalAttempts(quizId) : getLocalAttempts(quizId);
  }

  const supabase = await getServerSupabase();
  const { data, error } = await supabase
    .from("quiz_attempts")
    .select("*")
    .eq("quiz_id", quizId)
    .order("created_at", { ascending: false });

  if (error) return [];
  return data || [];
}// ─── Program Operations ───────────────────────────────

export async function getPrograms(local?: boolean): Promise<Program[]> {
  if (checkLocal(local)) {
    if (isServer) return serverGetLocalPrograms();
    // Client-side: read from localStorage (local.ts has getLocalPrograms)
    const { getLocalPrograms } = await import("./local");
    return getLocalPrograms();
  }

  const supabase = await getServerSupabase();
  const { data, error } = await supabase
    .from("programs")
    .select("*")
    .order("code", { ascending: true });

  if (error) return [];
  return data || [];
}

export async function getProgramById(
  id: string,
  local?: boolean
): Promise<Program | null> {
  if (checkLocal(local)) {
    return isServer ? serverGetLocalProgramById(id) || null : null;
  }

  const supabase = await getServerSupabase();
  const { data, error } = await supabase
    .from("programs")
    .select("*")
    .eq("id", id)
    .single();

  if (error) return null;
  return data;
}

export async function createProgram(
  input: { code: string; name: string; department?: string; description?: string },
  local?: boolean
): Promise<Program> {
  if (checkLocal(local)) {
    const program: Program = {
      id: `local-program-${Date.now()}`,
      code: input.code,
      name: input.name,
      department: input.department || null,
      description: input.description || null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    if (!isServer) {
      const { addLocalProgram } = await import("./local");
      addLocalProgram(program);
    }
    return program;
  }

  const supabase = await getServerSupabase();
  const { data, error } = await supabase
    .from("programs")
    .insert({
      code: input.code.toUpperCase(),
      name: input.name,
      department: input.department || null,
      description: input.description || null,
    })
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function updateProgram(
  input: { id: string; code?: string; name?: string; department?: string | null; description?: string | null },
  local?: boolean
): Promise<Program> {
  if (checkLocal(local)) {
    if (isServer) {
      // Server-side file update
      const path = join(process.cwd(), ".ollin-programs.json");
      if (existsSync(path)) {
        const programs = JSON.parse(readFileSync(path, "utf-8")) as Program[];
        const idx = programs.findIndex((p) => p.id === input.id);
        if (idx >= 0) {
          if (input.code) programs[idx].code = input.code;
          if (input.name) programs[idx].name = input.name;
          if (input.department !== undefined) programs[idx].department = input.department;
          if (input.description !== undefined) programs[idx].description = input.description;
          programs[idx].updated_at = new Date().toISOString();
          try { writeJsonFileSafe(path, programs); } catch { /* read-only fs */ }
          return programs[idx];
        }
      }
      throw new Error("Program not found");
    }
    // Client-side: update localStorage local data
    const { getLocalPrograms } = await import("./local");
    const programs = getLocalPrograms();
    const idx = programs.findIndex((p) => p.id === input.id);
    if (idx < 0) throw new Error("Program not found");
    if (input.code) programs[idx].code = input.code;
    if (input.name) programs[idx].name = input.name;
    if (input.department !== undefined) programs[idx].department = input.department;
    if (input.description !== undefined) programs[idx].description = input.description;
    programs[idx].updated_at = new Date().toISOString();
    localStorage.setItem("ollin_local_programs", JSON.stringify(programs));
    return programs[idx];
  }

  const supabase = await getServerSupabase();
  const { data, error } = await supabase
    .from("programs")
    .update({
      ...(input.code ? { code: input.code.toUpperCase() } : {}),
      ...(input.name ? { name: input.name } : {}),
      ...(input.department !== undefined ? { department: input.department } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
    })
    .eq("id", input.id)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function deleteProgram(id: string, local?: boolean): Promise<void> {
  if (checkLocal(local)) {
    if (isServer) return;
    const { getLocalPrograms } = await import("./local");
    const programs = getLocalPrograms().filter((p) => p.id !== id);
    localStorage.setItem("ollin_local_programs", JSON.stringify(programs));
    return;
  }
  const supabase = await getServerSupabase();
  await supabase.from("programs").delete().eq("id", id);
}

// ─── Course Operations ─────────────────────────────────

export async function getCourses(
  local?: boolean,
  programId?: string
): Promise<Course[]> {
  if (checkLocal(local)) {
    if (isServer) {
      const all = serverGetLocalCourses();
      if (!programId) return all;
      return all.filter((c) => c.program_id === programId || !c.program_id);
    }
    // Client-side: read from localStorage
    const { getLocalCourses } = await import("./local");
    const all = getLocalCourses();
    if (!programId) return all;
    return all.filter((c) => c.program_id === programId || !c.program_id);
  }

  const supabase = await getServerSupabase();
  // Supabase returns at most 1000 rows per select. The catalogue has more
  // courses than that, so read every page; the old single select cut the list
  // at 1000 and hid courses (and their quizzes) from Test quizzes.
  const rows: Course[] = [];
  const PAGE = 1000;
  for (let from = 0; ; from += PAGE) {
    let query = supabase
      .from("courses")
      .select("*")
      .order("code", { ascending: true })
      .order("id", { ascending: true });
    if (programId) {
      // Include courses for this program AND general courses (no program)
      query = query.or(`program_id.eq.${programId},program_id.is.null`);
    }
    const { data, error } = await query.range(from, from + PAGE - 1);
    if (error) return rows;
    rows.push(...((data || []) as Course[]));
    if (!data || data.length < PAGE) break;
  }
  return rows;
}

export async function getCourseById(
  id: string,
  local?: boolean
): Promise<Course | null> {
  if (checkLocal(local)) {
    return isServer ? serverGetLocalCourseById(id) || null : null;
  }

  const supabase = await getServerSupabase();
  const { data, error } = await supabase
    .from("courses")
    .select("*")
    .eq("id", id)
    .single();

  if (error) return null;
  return data;
}

export async function createCourse(
  input: { code: string; name: string; description?: string; department?: string; program_id?: string; year?: number | null },
  local?: boolean
): Promise<Course> {
  if (checkLocal(local)) {
    const course: Course = {
      id: `local-course-${Date.now()}`,
      code: input.code,
      name: input.name,
      description: input.description || null,
      department: input.department || null,
      program_id: input.program_id || null,
      year: input.year || null,
      created_by: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    if (!isServer) {
      const { addLocalCourse } = await import("./local");
      addLocalCourse(course);
    }
    return course;
  }

  const supabase = await getServerSupabase();
  const { data, error } = await supabase
    .from("courses")
    .insert({
      code: input.code.toUpperCase(),
      name: input.name,
      description: input.description || null,
      department: input.department || null,
      program_id: input.program_id || null,
      year: input.year || null,
    })
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function updateCourse(
  input: { id: string; code?: string; name?: string; description?: string | null; department?: string | null; program_id?: string | null; year?: number | null },
  local?: boolean
): Promise<Course> {
  if (checkLocal(local)) {
    if (isServer) {
      const path = join(process.cwd(), ".ollin-courses.json");
      if (existsSync(path)) {
        const courses = JSON.parse(readFileSync(path, "utf-8")) as Course[];
        const idx = courses.findIndex((c) => c.id === input.id);
        if (idx >= 0) {
          if (input.code) courses[idx].code = input.code;
          if (input.name) courses[idx].name = input.name;
          if (input.description !== undefined) courses[idx].description = input.description;
          if (input.department !== undefined) courses[idx].department = input.department;
          if (input.program_id !== undefined) courses[idx].program_id = input.program_id;
          if (input.year !== undefined) courses[idx].year = input.year;
          courses[idx].updated_at = new Date().toISOString();
          try { writeJsonFileSafe(path, courses); } catch { /* read-only fs */ }
          return courses[idx];
        }
      }
      throw new Error("Course not found");
    }
    const { getLocalCourses } = await import("./local");
    const courses = getLocalCourses();
    const idx = courses.findIndex((c) => c.id === input.id);
    if (idx < 0) throw new Error("Course not found");
    if (input.code) courses[idx].code = input.code;
    if (input.name) courses[idx].name = input.name;
    if (input.description !== undefined) courses[idx].description = input.description;
    if (input.department !== undefined) courses[idx].department = input.department;
    if (input.program_id !== undefined) courses[idx].program_id = input.program_id;
    if (input.year !== undefined) courses[idx].year = input.year;
    courses[idx].updated_at = new Date().toISOString();
    localStorage.setItem("ollin_local_courses", JSON.stringify(courses));
    return courses[idx];
  }

  const supabase = await getServerSupabase();
  const { data, error } = await supabase
    .from("courses")
    .update({
      ...(input.code ? { code: input.code.toUpperCase() } : {}),
      ...(input.name ? { name: input.name } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.department !== undefined ? { department: input.department } : {}),
      ...(input.program_id !== undefined ? { program_id: input.program_id } : {}),
      ...(input.year !== undefined ? { year: input.year } : {}),
    })
    .eq("id", input.id)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function deleteCourse(
  id: string,
  local?: boolean
): Promise<void> {
  if (checkLocal(local)) {
    if (isServer) return;
    const { getLocalCourses } = await import("./local");
    const courses = getLocalCourses().filter((c) => c.id !== id);
    localStorage.setItem("ollin_local_courses", JSON.stringify(courses));
    return;
  }

  const supabase = await getServerSupabase();
  await supabase.from("courses").delete().eq("id", id);
}

export async function getUserAttempts(
  local?: boolean
): Promise<QuizAttempt[]> {
  if (checkLocal(local)) return [];

  const supabase = await getServerSupabase();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return [];

  const { data, error } = await supabase
    .from("quiz_attempts")
    .select("*")
    .eq("participant_id", userData.user.id)
    .order("created_at", { ascending: false });

  if (error) return [];
  return data || [];
}

// ─── Host Analytics ────────────────────────────────────

export async function getQuizStats(
  quizId: string,
  local?: boolean
): Promise<QuizStats | null> {
  const quiz = await getQuizById(quizId, local);
  if (!quiz) return null;

  const attempts = await getQuizAttempts(quizId, local);
  const questions = await getQuizQuestions(quizId, local);

  const completedAttempts = attempts.filter((a) => a.status === "completed");
  const scores = completedAttempts.map((a) => a.score_percentage);
  const times = completedAttempts
    .map((a) => a.time_taken_seconds)
    .filter((t): t is number => t !== null);

  const questionStats = questions.map((q) => ({
    question_id: q.id,
    question_text: q.question_text,
    correct_percentage: 0,
    total_answers: 0,
  }));

  if (checkLocal(local)) {
    return {
      quiz,
      total_attempts: attempts.length,
      completed_attempts: completedAttempts.length,
      average_score:
        scores.length > 0
          ? scores.reduce((a, b) => a + b, 0) / scores.length
          : 0,
      average_time_seconds:
        times.length > 0
          ? times.reduce((a, b) => a + b, 0) / times.length
          : 0,
      highest_score: scores.length > 0 ? Math.max(...scores) : 0,
      lowest_score: scores.length > 0 ? Math.min(...scores) : 0,
      question_stats: questionStats,
    };
  }

  const supabase = await getServerSupabase();
  const { data: allAnswers } = await supabase
    .from("attempt_answers")
    .select("question_id, is_correct")
    .in(
      "attempt_id",
      completedAttempts.map((a) => a.id)
    );

  const answerMap = new Map<string, { correct: number; total: number }>();
  for (const ans of allAnswers || []) {
    const prev = answerMap.get(ans.question_id) || { correct: 0, total: 0 };
    prev.total += 1;
    if (ans.is_correct) prev.correct += 1;
    answerMap.set(ans.question_id, prev);
  }

  const enrichedQuestionStats = questionStats.map((qs) => {
    const stats = answerMap.get(qs.question_id);
    return {
      ...qs,
      total_answers: stats?.total || 0,
      correct_percentage:
        stats && stats.total > 0
          ? Math.round((stats.correct / stats.total) * 100)
          : 0,
    };
  });

  return {
    quiz,
    total_attempts: attempts.length,
    completed_attempts: completedAttempts.length,
    average_score:
      scores.length > 0
        ? scores.reduce((a, b) => a + b, 0) / scores.length
        : 0,
    average_time_seconds:
      times.length > 0
        ? times.reduce((a, b) => a + b, 0) / times.length
        : 0,
    highest_score: scores.length > 0 ? Math.max(...scores) : 0,
    lowest_score: scores.length > 0 ? Math.min(...scores) : 0,
    question_stats: enrichedQuestionStats,
  };
}
