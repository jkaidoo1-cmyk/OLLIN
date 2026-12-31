import { NextRequest, NextResponse } from "next/server";
import { readServerAttempts, updateServerAttempts, saveAnswer, getQuizQuestions } from "@/lib/data";
import { getSessionUser } from "@/lib/session";
import { checkThrottle } from "@/lib/rate-limit";
import { isAnswerCorrect } from "@/lib/grading";
import { isLocalRequest } from "@/lib/server-host";
import { serverError } from "@/lib/api-errors";
import type { QuizAttempt } from "@/lib/types";

/** File-mode attempt rows carry an answers map (question_id → selection). */
type AttemptRow = QuizAttempt & { answers?: Record<string, string> | null };

/**
 * POST /api/attempts/[id]/answer — autosave one answer during a quiz.
 *
 * Hardened (guide: never trust client input for state/grades):
 *  - The client's is_correct/marks_awarded are IGNORED. Correctness is derived
 *    server-side from the stored questions, mirroring the submit route's
 *    grading — otherwise any participant could autosave a perfect score.
 *  - The attempt must exist and still be in_progress.
 *  - An attempt tied to a logged-in participant can only be written by that
 *    participant (or an admin). Anonymous attempts have no credential to check.
 *  - Inputs are clamped; request rates are throttled.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const throttle = checkThrottle(request, "answer-write", 120, 60_000);
    if (throttle.blocked) {
      return NextResponse.json(
        { error: throttle.message },
        { status: 429, headers: { "Retry-After": String(throttle.retryAfterSeconds) } }
      );
    }

    const local = isLocalRequest(request);
    const { id } = await params;
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
    }
    const questionId = String(body.question_id ?? "").slice(0, 120);
    const selected = String(body.selected_answer ?? "").slice(0, 500);
    if (!questionId || body.selected_answer === undefined) {
      return NextResponse.json(
        { error: "question_id and selected_answer are required" },
        { status: 400 }
      );
    }

    // The attempt lives in quiz_attempts on a deployed host and in the file
    // store on a local one. Looking in the file store alone answered 404 to
    // every autosave in production, so in-progress answers were never saved.
    let attempt = readServerAttempts().find((a) => a.id === id) as AttemptRow | undefined;
    let dbParticipantId: string | null = null;
    if (!attempt && !local) {
      try {
        const { createAdminClient } = await import("@/lib/supabase/server");
        const admin = await createAdminClient();
        if (admin) {
          const { data: row } = await admin
            .from("quiz_attempts")
            .select("id,quiz_id,participant_id,status")
            .eq("id", id)
            .maybeSingle();
          if (row) {
            dbParticipantId = row.participant_id ?? null;
            attempt = {
              id: row.id,
              quiz_id: row.quiz_id,
              status: row.status,
              participant_email: null,
              answers: null,
            } as unknown as AttemptRow;
          }
        }
      } catch {
        /* reported as not found below */
      }
    }
    if (!attempt) {
      return NextResponse.json({ error: "Attempt not found" }, { status: 404 });
    }
    if (attempt.status !== "in_progress") {
      return NextResponse.json({ error: "This attempt is already finished" }, { status: 409 });
    }

    // Ownership is the stored participant id where one exists, the email for
    // older file records. A client-supplied identity is never trusted.
    const storedOwnerId = dbParticipantId ?? (attempt as { participant_id?: string | null }).participant_id ?? null;
    if (storedOwnerId) {
      const session = await getSessionUser(request).catch(() => null);
      const allowed =
        !!session && (session.id === storedOwnerId || session.role === "admin");
      if (!allowed) {
        return NextResponse.json({ error: "Not your attempt" }, { status: 403 });
      }
    } else if (attempt.participant_email) {
      const session = await getSessionUser(request).catch(() => null);
      const allowed =
        !!session && (session.email === attempt.participant_email || session.role === "admin");
      if (!allowed) {
        return NextResponse.json({ error: "Not your attempt" }, { status: 403 });
      }
    }

    // Server-derived correctness — the SAME comparison the submit route uses,
    // so autosave feedback can't disagree with the final score (a stored
    // answer key in option-text form used to look wrong here).
    let questions = await getQuizQuestions(attempt.quiz_id, local);
    if (questions.length === 0) questions = await getQuizQuestions(attempt.quiz_id, true);
    const q = questions.find((qq) => qq.id === questionId);
    const options = Array.isArray(q?.options) ? (q.options as unknown[]).map(String) : [];
    const isCorrect = !!q && isAnswerCorrect(selected, String(q.correct_answer ?? ""), options);
    const marks = isCorrect ? (q?.marks ?? 1) : 0;

    // File mode keeps the autosave on the attempt row itself; the row-level
    // answer store below is the Supabase-backed path. Locked update: re-read
    // the row now, so an answer saved at the same time (another tab or
    // question) is not overwritten. A new row has no answers map yet, so
    // create it — otherwise the autosave was dropped for new attempts.
    updateServerAttempts((list) =>
      list.map((a) => {
        if (a.id !== id) return a;
        const row = a as unknown as AttemptRow;
        if (!row.answers || typeof row.answers !== "object" || Array.isArray(row.answers)) {
          row.answers = {};
        }
        row.answers[questionId] = selected;
        return a;
      })
    );

    try {
      await saveAnswer(id, questionId, selected, isCorrect, marks, local);
    } catch { /* Supabase unconfigured — the attempt row carries the answer */ }

    return NextResponse.json({ success: true, is_correct: isCorrect });
  } catch (error) {
    return serverError("attempts.answer", error, {
      message:
        "That answer didn't reach the server. Your choice is kept on this page — it will be graded when you submit.",
    });
  }
}
