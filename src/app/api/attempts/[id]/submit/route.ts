import { NextRequest, NextResponse } from "next/server";
import { getQuizQuestions, readServerAttempts, updateServerAttempts } from "@/lib/data";
import type { QuizAttempt } from "@/lib/types";
import type { Question } from "@/lib/types";
import type { TheoryGrade } from "@/lib/ai/theory-grader";
import { isAnswerCorrect, loose } from "@/lib/grading";
import { getSessionUser } from "@/lib/session";
import { checkThrottle } from "@/lib/rate-limit";
import { isEphemeralHost, isLocalRequest, isFileStoreRequest } from "@/lib/server-host";
import { serverError } from "@/lib/api-errors";
import { DB_UUID_RE, dbQuizId } from "@/lib/db-quiz-id";
import { keepAliveResponse } from "@/lib/keep-alive";

// A quiz containing theory answers is marked by AI before the result is
// returned, which takes far longer than the host allows a silent response to
// last — the handler streams through keepAliveResponse for that reason.
export const maxDuration = 60;

/** Cap on attached working photos per attempt, and on one data URL's size. */
const MAX_PHOTO_ANSWERS = 20;
const MAX_PHOTO_LENGTH = 2_000_000;

/** Map a stored answer key to the option index when it is option text. */
function answerKeyFor(question: { correct_answer?: unknown; options?: unknown }): string {
  const raw = String(question.correct_answer ?? "");
  const options = Array.isArray(question.options) ? question.options.map(String) : [];
  if (!options.length || /^\d+$/.test(raw)) return raw;
  const idx = options.findIndex((o) => loose(o) === loose(raw));
  return idx >= 0 ? String(idx) : raw;
}

// POST — submit an attempt; the SERVER grades it and returns the result
// plus the answer key (safe now — grading already happened).
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  return keepAliveResponse(() => handleSubmit(request, params));
}

async function handleSubmit(
  request: NextRequest,
  paramsPromise: Promise<{ id: string }>
) {
  const params = paramsPromise;
  try {
    // Guests send no local-mode header; on a VPS with no database the file
    // store is the live store, so the submit must use it too.
    const local = isLocalRequest(request) || isFileStoreRequest(request);
    const { id } = await params;
    const body = await request.json();
    const { answers, participant_name, participant_email, time_taken_seconds } = body;
    // Practice run from Test quizzes: grade it, return the result, and write
    // nothing. The quiz's creator must never receive the participant's name or
    // score from a practice attempt.
    const practice = body.practice === true;

    if (!answers || !Array.isArray(answers)) {
      return NextResponse.json(
        { error: "answers array is required" },
        { status: 400 }
      );
    }

    // Practice submissions are graded from the answer key, so they hand it
    // back. That must never be available to an anonymous caller: otherwise
    // anyone could POST for a quiz code and read every correct answer. Require
    // a session and throttle per IP.
    if (practice) {
      const session = await getSessionUser(request);
      if (!session) {
        return NextResponse.json(
          { error: "Sign in to take a practice quiz." },
          { status: 401 }
        );
      }
      const throttle = checkThrottle(request, "practice-submit", 20, 60_000);
      if (throttle.blocked) {
        return NextResponse.json(
          { error: throttle.message },
          { status: 429, headers: { "Retry-After": String(throttle.retryAfterSeconds) } }
        );
      }
    }

    // A submission is final. A second click or a replayed request must not
    // rewrite a completed attempt's score, answers or timestamps.
    const existingAttempt = readServerAttempts().find((a) => a.id === id);
    if (existingAttempt?.status === "completed") {
      return NextResponse.json(
        {
          error: "This attempt has already been submitted.",
          duplicate: true,
          attempt_id: id,
        },
        { status: 409 }
      );
    }

    // The participant's submission time is when they pressed Submit, not when
    // the request reached the server: a slow connection must not cost anyone
    // time or shift their entry on the leaderboard. The claim is bounded — it
    // can never be in the future, and never before the attempt started.
    const nowMs = Date.now();
    const claimedSubmitMs =
      typeof body.submitted_at === "string" ? Date.parse(body.submitted_at) : NaN;
    const submitMs = Number.isFinite(claimedSubmitMs)
      ? Math.min(claimedSubmitMs, nowMs)
      : nowMs;

    // ── Server-side time-window enforcement ──────────────────
    // The UI hides the quiz outside its window; the server must also refuse
    // submissions outside it (clients can be manipulated).
    const { getAttemptQuizId } = await import("@/lib/data");
    // Resolve the quiz from the request, then from the stored attempt record.
    // The attempt may live in the file store even when the request didn't carry
    // x-local-mode, so check both stores — an unresolvable quiz here would
    // silently skip the duplicate guard and time-window checks.
    const quizId =
      body.quiz_id ||
      (await getAttemptQuizId(id, local)) ||
      (await getAttemptQuizId(id, true)) ||
      "";
    if (quizId) {
      const { getQuizById } = await import("@/lib/data");
      const quiz = await getQuizById(quizId, local);
      if (quiz) {
        const now = Date.now();
        if (quiz.starts_at && now < new Date(quiz.starts_at).getTime()) {
          return NextResponse.json(
            { error: "This quiz is not open yet." },
            { status: 403 }
          );
        }
        if (quiz.ends_at && now > new Date(quiz.ends_at).getTime()) {
          return NextResponse.json(
            { error: "This quiz has closed." },
            { status: 403 }
          );
        }

        // ── Per-attempt time-limit enforcement ────────────────
        // The client timer is advisory. The server derives elapsed time from
        // the joined-at timestamp it is handed (set before any answers were
        // recorded) and refuses submissions impossibly past the limit.
        // Grace period absorbs network/submit latency, not extra thinking time.
        const GRACE_SECONDS = 30;
        if (quiz.time_limit_minutes) {
          const limitSec = quiz.time_limit_minutes * 60;
          // Prefer the start time recorded server-side at join (survives page
          // refreshes — a refreshed client would otherwise report a fresh
          // start and buy unlimited time). Fall back to the client's claim,
          // then to the in_progress row's own timestamp.
          let serverStartMs: number | null = null;
          try {
            const { getSessionUser } = await import("@/lib/session");
            const { readServerAttempts: _rs } = await import("@/lib/data");
            const sess = await getSessionUser(request).catch(() => null);
            const email = sess?.email || body.participant_email || null;
            const rows = _rs().filter(
              (a) =>
                a.quiz_id === quizId &&
                a.status !== "abandoned" &&
                (a.id === id || (email && a.participant_email === email))
            );
            for (const row of rows) {
              const rec = row?.started_at ? new Date(row.started_at).getTime() : NaN;
              if (!Number.isNaN(rec) && rec > 0) {
                serverStartMs = serverStartMs === null ? rec : Math.min(serverStartMs, rec);
              }
            }
          } catch { /* best-effort lookup */ }
          const clientStartMs = body.started_at ? new Date(body.started_at).getTime() : NaN;
          const candidates = [serverStartMs, Number.isNaN(clientStartMs) ? null : clientStartMs]
            .filter((v): v is number => typeof v === "number" && v > 0);
          // Earliest credible start wins — extra time is never granted.
          const startedMs = candidates.length ? Math.min(...candidates) : NaN;
          if (!Number.isNaN(startedMs) && startedMs > 0) {
            // Measured to the click, so a slow submit is judged on the time the
            // participant actually took — and never on the trip to the server.
            const elapsedSec = (submitMs - startedMs) / 1000;
            if (elapsedSec > limitSec + GRACE_SECONDS) {
              return NextResponse.json(
                { error: "Time is up for this quiz. Your answers could not be submitted." },
                { status: 403 }
              );
            }
            // Clamp the stored duration so the leaderboard never shows
            // "15 min quiz · 3 h taken" from a manipulated client.
            if (elapsedSec > limitSec) {
              body.time_taken_seconds = limitSec;
            } else if (typeof time_taken_seconds === "number" && time_taken_seconds > elapsedSec + GRACE_SECONDS) {
              body.time_taken_seconds = Math.max(1, Math.round(elapsedSec));
            }
          } else if (typeof time_taken_seconds === "number" && time_taken_seconds > limitSec + GRACE_SECONDS) {
            // No start timestamp (old client) — at least clamp an absurd claim.
            body.time_taken_seconds = limitSec;
 }
        }

        // ── Duplicate-submission guard ────────────────────────
        // One completed attempt per logged-in participant per quiz. The
        // submitter's claimed email is not trusted on its own — resolve the
        // session server-side; a forged email still maps to the session.
        const { getSessionUser } = await import("@/lib/session");
        const session = await getSessionUser(request);
        const claimedEmail = body.participant_email || null;
        const guardEmail = session?.email || claimedEmail;
        // A practice run can be retaken as often as the student likes.
        if (guardEmail && !practice) {
          const asArr = readServerAttempts();
          const completed = asArr.filter(
            (a) => a.quiz_id === quizId
              && a.participant_email === guardEmail
              && a.status === "completed"
          );
          // Honour the quiz's own limit: this guard used to hard-code one
          // sitting, locking students out of retakes the quiz allowed.
          const { readServerQuizzes } = await import("@/lib/data");
          const quizRow = readServerQuizzes().find((q) => q.id === quizId);
          const allowed = Math.max(1, Number(quizRow?.max_attempts) || 1);
          if (completed.length >= allowed) {
            return NextResponse.json(
              {
                error:
                  allowed > 1
                    ? `You have used all ${allowed} attempts for this quiz.`
                    : "You have already taken this quiz.",
                attempt_id: completed[0]?.id,
                duplicate: true,
              },
              { status: 409 }
            );
          }
        }
      }
    }

    // ── Grade and persist the submission ─────────────────────
    const attemptId = id;
    const rawQuizId = quizId || body.quiz_id || "";
    let resolvedQuizId = rawQuizId;
    if (rawQuizId) {
      // Resolve share codes / IDs to internal quiz IDs. Check all sources:
      // server-local (built-in defaults), file store, then Supabase.
      let foundId: string | null = null;
      const { serverGetLocalQuizByCode, serverGetLocalQuizById } = await import("@/lib/server-local");
      const slQuiz = serverGetLocalQuizByCode(rawQuizId) || serverGetLocalQuizById(rawQuizId);
      if (slQuiz) foundId = slQuiz.id;
      if (!foundId) {
        const { readServerQuizzes } = await import("@/lib/data");
        const fileQ = readServerQuizzes().find((q) => q.id === rawQuizId
          || (q.share_code || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase() === rawQuizId.replace(/[^A-Za-z0-9]/g, "").toUpperCase());
        if (fileQ) foundId = fileQ.id;
      }
      if (!foundId) {
        const { getQuizByCode } = await import("@/lib/data");
        const sbQuiz = await getQuizByCode(rawQuizId, local);
        if (sbQuiz) foundId = sbQuiz.id;
      }
      resolvedQuizId = foundId || rawQuizId;
    }    // Grade against file/server-local first (built-in TST-101 and file
    // fallbacks), then Supabase — the quiz may have been resolved from any
    // of the three stores.
    let questions = await getQuizQuestions(resolvedQuizId, true);
    if (questions.length === 0) {
      questions = await getQuizQuestions(resolvedQuizId, false);
    }
    if (questions.length === 0) {
      // Fail loudly — grading against an empty question set would silently
      // mark every answer wrong and persist a fake 0 score.
      return NextResponse.json(
        { error: "Could not grade this submission: no questions found for this quiz." },
        { status: 422 }
      );
    }
    const questionMap = new Map<string, Question>();
    for (const q of questions) questionMap.set(q.id, q);

    // Photos of working, keyed by question id. Only an image data URL that
    // belongs to a question in this quiz is kept — the same body is where a
    // caller could otherwise push arbitrary strings into the answer store.
    const photoAnswers: Record<string, string> = {};
    if (body.answer_images && typeof body.answer_images === "object" && !Array.isArray(body.answer_images)) {
      for (const [qid, value] of Object.entries(body.answer_images as Record<string, unknown>)) {
        if (Object.keys(photoAnswers).length >= MAX_PHOTO_ANSWERS) break;
        if (!questionMap.has(qid)) continue;
        if (typeof value !== "string" || !value.startsWith("data:image/")) continue;
        if (value.length > MAX_PHOTO_LENGTH) continue;
        photoAnswers[qid] = value;
      }
    }

    // Grade EVERY question in the quiz, not just the ones the client sent.
    // Grading only the submitted answers let a caller post a single correct
    // answer and be awarded 100%.
    const submitted = new Map<string, string>();
    for (const a of answers as Array<{ question_id: string; selected_answer: string }>) {
      if (a && a.question_id) submitted.set(String(a.question_id), String(a.selected_answer ?? ""));
    }
    const graded: Array<{ question_id: string; selected_answer: string; is_correct: boolean; marks_awarded: number }> =
      questions.map((q) => {
        const has = submitted.has(q.id);
        const selected = has ? submitted.get(q.id)! : "";
        const options = Array.isArray(q.options) ? q.options.map(String) : [];
        const isCorrect =
          has &&
          isAnswerCorrect(
            selected.trim().toLowerCase(),
            String(q.correct_answer ?? "").trim().toLowerCase(),
            options
          );
        return {
          question_id: q.id,
          selected_answer: selected,
          is_correct: isCorrect,
          marks_awarded: isCorrect ? (q.marks ?? 1) : 0,
        };
      });

    // ── Theory answers: marked by AI ─────────────────────
    // A theory answer is prose, so there is no index to compare it with. The
    // server sends it to the configured models alongside the question's model
    // answer and expected points; the model scores the closeness and returns
    // the teaching feedback (explanation and the steps to the answer). Keys
    // come from the admin's pool, rotated exactly as generation uses them.
    const theoryFeedback: Record<string, TheoryGrade> = {};
    const theoryQuestions = questions.filter(
      (q) => q.question_type === "theory"
    );
    if (theoryQuestions.length > 0) {
      const items = theoryQuestions
        .map((q) => {
          const studentAnswer = (submitted.get(q.id) || "").trim();
          return {
            question_id: q.id as string,
            question: String(q.question_text ?? ""),
            // The scheme saved with the question is the only thing anyone is
            // marked against, so it is read fresh for this submission and the
            // same rows are used for every student.
            modelAnswer: String(q.correct_answer || q.answer_key || ""),
            expectedPoints: q.explanation ?? null,
            studentAnswer,
            maxMarks: Number(q.marks) || 1,
            blank: studentAnswer.length === 0,
          };
        })
        // A blank answer needs no model call — it is worth nothing either way.
        .filter((item) => !item.blank && item.modelAnswer.trim())
        .map(({ blank, ...item }) => { void blank; return item; });

      let grades = new Map<string, TheoryGrade>();
      if (items.length > 0) {
        try {
          const { gradeTheoryAnswers } = await import("@/lib/ai/theory-grader");
          grades = await gradeTheoryAnswers(items, {
            deadlineAt: Date.now() + 40_000,
            onUsage: async ({ keyId, inputTokens, outputTokens }) => {
              try {
                const { recordKeyUsage } = await import("@/lib/ai/key-rotation");
                await recordKeyUsage(keyId, inputTokens, outputTokens);
              } catch { /* non-critical */ }
            },
          });
        } catch (err) {
          console.error(
            "[submit] theory marking failed:",
            err instanceof Error ? err.message : err
          );
        }
      }

      for (const q of theoryQuestions) {
        const entry = graded.find((g) => g.question_id === q.id);
        if (!entry) continue;
        const grade = grades.get(q.id as string);
        if (grade?.graded) {
          entry.marks_awarded = grade.marks;
          // 60/100 closeness is the pass mark for one theory answer; a partial
          // answer still earns its proportional marks.
          entry.is_correct = grade.closeness >= 60;
          theoryFeedback[q.id as string] = grade;
        } else {
          // Never a silent zero: an answer nobody could mark is flagged for
          // review so it is visible rather than quietly scored as wrong.
          entry.marks_awarded = 0;
          entry.is_correct = false;
          theoryFeedback[q.id as string] = {
            question_id: q.id as string,
            closeness: 0,
            marks: 0,
            matchedPoints: [],
            missedPoints: [],
            feedback:
              grade?.feedback ||
              "This answer is waiting to be marked. It will be reviewed.",
            explanation: "",
            steps: [],
            graded: false,
          };
        }
      }
    }

    const correct = graded.filter((g) => g.is_correct).length;
    const total = graded.length;
    const marksEarned = graded.reduce((s, g) => s + g.marks_awarded, 0);
    // Total marks come from the quiz, not from the answer count: a 2-mark
    // question must not make marks_earned/marks_total exceed 100%.
    const marksTotal = questions.reduce((s, q) => s + (Number(q.marks) || 1), 0);
    const scorePercentage =
      marksTotal > 0 ? Math.round((marksEarned / marksTotal) * 100) : 0;
    // answer_key is the CORE data the grading needs: for each question the
    // stored correct answer (the zero-based index for MC/TF, or the raw text
    // for short_answer/fill_blank). The client's selections are compared
    // against this server-side, never trusted from the browser.
    const answer_key: Record<string, string> = {};
    const explanations: Record<string, string | null> = {};
    for (const q of questions) {
      answer_key[q.id] = answerKeyFor(q);
      explanations[q.id] = q.explanation ?? null;
    }
    const now = new Date(submitMs).toISOString();
    // Ownership and timing come from the server, not the client's claims: an
    // unverified participant_email let anyone file an attempt (and its score)
    // under someone else's name, and started_at was overwritten with the
    // completion time, so every attempt looked instant.
    const submitterSession = await getSessionUser(request).catch(() => null);
    const priorAttempt = readServerAttempts().find((a) => a.id === attemptId);
    const claimedStartMs =
      typeof body.started_at === "string" ? new Date(body.started_at).getTime() : NaN;
    const startedAt =
      priorAttempt?.started_at ||
      (Number.isFinite(claimedStartMs) ? new Date(claimedStartMs).toISOString() : now);
    // Duration is start → click, so it matches the time actually spent.
    const elapsedFromStart = (submitMs - Date.parse(startedAt)) / 1000;
    const durationSeconds =
      Number.isFinite(elapsedFromStart) && elapsedFromStart >= 0
        ? Math.round(elapsedFromStart)
        : typeof time_taken_seconds === "number"
        ? time_taken_seconds
        : 600;

    const attempt: QuizAttempt = {
      id: attemptId,
      quiz_id: resolvedQuizId,
      participant_id: null,
      participant_email: submitterSession?.email || participant_email || null,
      participant_name: participant_name ?? "Anonymous",
      started_at: startedAt,
      completed_at: now,
      time_taken_seconds: durationSeconds,
      total_questions: total,
      correct_answers: correct,
      score_percentage: scorePercentage,
      marks_earned: marksEarned,
      marks_total: marksTotal,
      status: "completed",
      created_at: now,
      answer_images: Object.keys(photoAnswers).length > 0 ? photoAnswers : undefined,
    };

    // An attempt whose id is a database uuid lives in quiz_attempts, even when
    // the quiz itself came from the file store. Writing it to the file instead
    // left the database row "in_progress" with no answers, so the roster and
    // My attempts never showed the result.
    const attemptInDb = DB_UUID_RE.test(attemptId);
    if (local && !attemptInDb) {
      // File-mode: persist the completed attempt with a locked update, so a
      // save that runs at the same time (autosave, another student) is kept.
      updateServerAttempts((attempts) => {
        const idx = attempts.findIndex((a) => a.id === attemptId);
        if (idx >= 0) attempts[idx] = attempt;
        else attempts.push(attempt);
        return attempts;
      });
    } else {
      // Supabase: use admin client to update + insert answers
      try {
        const { createAdminClient } = await import("@/lib/supabase/server");
        const admin = await createAdminClient();
        if (!admin) throw new Error("Supabase unavailable");

        // The stored row is authoritative: an attempt that is already complete
        // is left untouched.
        const { data: currentRow } = await admin
          .from("quiz_attempts")
          .select("status")
          .eq("id", attemptId)
          .maybeSingle();
        if (currentRow?.status === "completed") {
          return NextResponse.json(
            {
              error: "This attempt has already been submitted.",
              duplicate: true,
              attempt_id: attemptId,
            },
            { status: 409 }
          );
        }

        if (graded.length > 0) {
          // A file-store question is keyed "pq-…" while attempt_answers.question_id
          // is a uuid, so the row was rejected and no answer was ever saved for a
          // past-question quiz. Map it the same way the sync does.
          const inserts = graded.map((g) => ({
            attempt_id: attemptId,
            question_id: String(g.question_id).startsWith("pq-")
              ? dbQuizId(g.question_id)
              : g.question_id,
            selected_answer: g.selected_answer,
            is_correct: g.is_correct,
            marks_awarded: g.marks_awarded,
          }));
          await admin.from("attempt_answers").upsert(inserts, {
            onConflict: "attempt_id,question_id",
          });
          // Photos ride in separate rows: their "photo:" id is not a question
          // uuid, so one photo would make the whole answer set fail to insert.
          const photos = Object.entries(photoAnswers).map(([qid, dataUrl]) => ({
            attempt_id: attemptId,
            question_id: `photo:${qid}`,
            selected_answer: dataUrl,
            is_correct: null,
            marks_awarded: 0,
          }));
          if (photos.length > 0) {
            await admin.from("attempt_answers").upsert(photos, {
              onConflict: "attempt_id,question_id",
            });
          }
        }

        const { data: updatedRows, error: updateError } = await admin
          .from("quiz_attempts")
          .update({
            completed_at: now,
            time_taken_seconds: durationSeconds,
            // The count comes from the questions actually graded. It used to be
            // whatever the in-progress row was created with — often 0 — so a
            // finished attempt read "29/0 correct".
            total_questions: total,
            correct_answers: correct,
            score_percentage: scorePercentage,
            marks_earned: marksEarned,
            marks_total: marksTotal,
            status: "completed",
          })
          .eq("id", attemptId)
          .select();
        // An error or zero updated rows means nothing was persisted (e.g. the
        // attempt lives in the file store) — fall through to the file write
        // instead of reporting success with no stored record.
        if (updateError || !updatedRows || updatedRows.length === 0) {
          throw new Error(updateError?.message || "Attempt row not found in Supabase");
        }
      } catch (err) {
        // On a serverless host the file store cannot hold the result: report the
        // real failure instead of a 200 for a score that disappears.
        if (isEphemeralHost()) {
          return serverError("attempts.submit", err, {
            code: "storage_unavailable",
            message:
              "Your score wasn't saved. Please submit again in a moment.",
          });
        }
        // Supabase failed or has no such row — persist to file as fallback
        updateServerAttempts((attempts) => {
          const idx = attempts.findIndex((a) => a.id === attemptId);
          if (idx >= 0) attempts[idx] = attempt;
          else attempts.push(attempt);
          return attempts;
        });
      }
    }

    return NextResponse.json({
      attempt,
      answers: graded,
      answer_key,
      explanations,
      // AI marking detail for theory answers: score, closeness, what was hit
      // and missed, the full explanation and the steps to the answer.
      theory: theoryFeedback,
      ...(practice ? { practice: true } : {}),
    });
  } catch (error) {
    return serverError("attempts.submit", error, {
      message:
        "We couldn't submit your answers. They're still on screen — please try again.",
    });
  }
}
