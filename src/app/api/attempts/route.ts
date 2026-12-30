import { NextRequest, NextResponse } from "next/server";
import { readServerAttempts, updateServerAttempts } from "@/lib/data";
import { getSessionUser, type SessionUser } from "@/lib/session";
import { checkThrottle } from "@/lib/rate-limit";
import { serverError, userError } from "@/lib/api-errors";
import { isEphemeralHost, isLocalRequest } from "@/lib/server-host";
import { dbQuizId } from "@/lib/db-quiz-id";

// ── Input clamping helpers ─────────────────────────────
// Every client-supplied field is length/range-capped before it reaches the
// store, so an abusive payload can't bloat the data file or poison stats.
const clampStr = (v: unknown, max: number): string =>
  String(v ?? "").trim().slice(0, max);

function clampInt(v: unknown, min: number, max: number, fallback: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The id that owns an attempt in Postgres.
 *
 * Supabase sessions carry the profile uuid directly. Seeded / file-store
 * accounts ("demo-001", "admin-001") do not: their attempts were stored
 * unowned, so they never appeared in "My attempts" and a retake was never
 * matched against the limit. Resolve the profile that owns their email.
 */
async function resolveParticipantId(
  admin: NonNullable<Awaited<ReturnType<(typeof import("@/lib/supabase/server"))["createAdminClient"]>>>,
  session: { id: string; email: string }
): Promise<string | null> {
  if (UUID_RE.test(session.id)) return session.id;
  if (!session.email) return null;
  const { data } = await admin
    .from("profiles")
    .select("id")
    .ilike("email", session.email)
    .maybeSingle();
  const id = (data as { id?: string } | null)?.id;
  return id && UUID_RE.test(id) ? id : null;
}

const FORBIDDEN_ROSTER = { error: "Only the quiz creator or an admin can view attempts" };

/** A roster (participant names and scores) belongs to the quiz's creator or an admin. */
function ownsAllQuizzes(
  session: SessionUser | null,
  quizIds: string[],
  quizzes: Array<{ id: string; host_id?: string | null }>
): boolean {
  if (!session) return false;
  if (session.role === "admin") return true;
  return quizIds.every((id) => quizzes.some((q) => q.id === id && q.host_id === session.id));
}

function clampDate(v: unknown): string | null {
  if (typeof v !== "string" || !v) return null;
  const ms = new Date(v).getTime();
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

/**
 * Upsert one attempt under the file lock, so two saves at the same time do
 * not drop each other's changes. The save throws on a read-only filesystem
 * (Vercel without Supabase); returns false then so the caller can tell the
 * student that nothing was stored.
 * With `retireInProgress`, a timed-out marker also replaces a leftover
 * in_progress row for the same participant + quiz.
 */
function persistAttempt(
  attempt: ReturnType<typeof readServerAttempts>[number],
  retireInProgress = false
): boolean {
  try {
    updateServerAttempts((list) => {
      let idx = list.findIndex((a) => a.id === attempt.id);
      if (idx < 0 && retireInProgress && attempt.status === "timed_out" && attempt.participant_email) {
        idx = list.findIndex(
          (a) => a.quiz_id === attempt.quiz_id && a.participant_email === attempt.participant_email && a.status === "in_progress"
        );
      }
      if (idx >= 0) list[idx] = attempt;
      else list.push(attempt);
      return list;
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * GET /api/attempts?quiz_id=xxx&mine=true — Fetch server-side attempts.
 *   - mine=true: attempts recorded for the logged-in user's email (any mode)
 *   - quiz_id=X: attempts for one quiz
 */
export async function GET(request: NextRequest) {
  try {
    const quizId = request.nextUrl.searchParams.get("quiz_id");
    const mine = request.nextUrl.searchParams.get("mine") === "true";
    // Batch form (?quiz_ids=a,b,c) for the dashboard overview: one request
    // instead of one per quiz. Each request costs 1-2s end to end, so the
    // per-quiz loop made a ten-quiz dashboard take twenty seconds.
    const UUID_PARAM = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const quizIds = (request.nextUrl.searchParams.get("quiz_ids") || "")
      .split(",")
      .map((s) => s.trim())
      .filter((s) => UUID_PARAM.test(s))
      .slice(0, 100);

    // Database mode: attempts live in quiz_attempts. The file store is only a
    // dev convenience and is empty/read-only on a serverless host, which made
    // "My attempts" and every roster look blank on the deployment.
    if (!isLocalRequest(request)) {
      const { createAdminClient } = await import("@/lib/supabase/server");
      const admin = await createAdminClient();
      if (admin) {
        const limitRaw = parseInt(request.nextUrl.searchParams.get("limit") || "200", 10);
        const limit = Math.min(500, Math.max(1, Number.isFinite(limitRaw) ? limitRaw : 200));
        const session = await getSessionUser(request).catch(() => null);
        const accountId = session ? await resolveParticipantId(admin, session) : null;

        let query = admin
          .from("quiz_attempts")
          .select("*")
          .order("started_at", { ascending: false })
          .limit(limit);

        if (mine) {
          if (!session) {
            return userError("auth_required");
          }
          // An account with no profile has no rows in Postgres.
          if (!accountId) return NextResponse.json({ attempts: [] });
          query = query.eq("participant_id", accountId);
        } else if (quizId || quizIds.length) {
          if (!session) {
            return NextResponse.json({ error: "Only the quiz creator or an admin can view attempts" }, { status: 403 });
          }
          const dbIds = (quizId ? [quizId] : quizIds).map(dbQuizId);
          if (session.role !== "admin") {
            const { data: owned } = await admin
              .from("quizzes")
              .select("id, host_id")
              .in("id", dbIds);
            if (!ownsAllQuizzes(session, dbIds, owned || [])) {
              return NextResponse.json(FORBIDDEN_ROSTER, { status: 403 });
            }
          }
          query = quizId ? query.eq("quiz_id", dbIds[0]) : query.in("quiz_id", dbIds);
        } else if (!session || session.role !== "admin") {
          return userError("forbidden");
        }

        const { data, error } = await query;
        if (error) {
          return serverError("attempts.list", error, {
            message: "We couldn't load the attempts. Refresh the page and try again.",
          });
        }
        return NextResponse.json({ attempts: data || [] });
      }
      if (isEphemeralHost()) {
        // No env-var names or "deployment has no database" for students: that
        // is our configuration, not their problem to read or act on.
        console.error("[attempts.list] no database configured on this host");
        return userError("service_unavailable", {
          message: "We couldn't load attempts right now. Please try again shortly.",
        });
      }
    }

    const allAttempts = readServerAttempts();
    // Response-size cap: a quiz id with thousands of rows must not be able to
    // stall the browser or the JSON serializer.
    const limitRaw = parseInt(request.nextUrl.searchParams.get("limit") || "200", 10);
    const limit = Math.min(500, Math.max(1, Number.isFinite(limitRaw) ? limitRaw : 200));

    if (mine) {
      const session = await getSessionUser(request);
      if (!session) {
        return userError("auth_required");
      }
      const myAttempts = allAttempts
        .filter((a) => a.participant_email === session.email)
        .sort((a, b) =>
          String(b.completed_at || b.started_at || "").localeCompare(String(a.completed_at || a.started_at || ""))
        )
        .slice(0, limit);
      return NextResponse.json({ attempts: myAttempts });
    }

    if (quizId) {
      // Single quiz — only its creator or an admin may read the roster
      // (names + scores); anyone can hit this URL by guessing quiz ids.
      const { readServerQuizzes } = await import("@/lib/data");
      const session = await getSessionUser(request);
      if (!ownsAllQuizzes(session, [quizId], readServerQuizzes())) {
        return NextResponse.json(FORBIDDEN_ROSTER, { status: 403 });
      }
      const quizAttempts = allAttempts
        .filter((a) => a.quiz_id === quizId)
        .sort((a, b) => String(b.completed_at || "").localeCompare(String(a.completed_at || "")))
        .slice(0, limit);
      return NextResponse.json({ attempts: quizAttempts });
    }

    if (quizIds.length) {
      // Batch read for the creator's dashboard — same rule as a single quiz.
      const { readServerQuizzes } = await import("@/lib/data");
      const session = await getSessionUser(request);
      if (!ownsAllQuizzes(session, quizIds, readServerQuizzes())) {
        return NextResponse.json(FORBIDDEN_ROSTER, { status: 403 });
      }
      const batch = allAttempts
        .filter((a) => quizIds.includes(a.quiz_id))
        .sort((a, b) =>
          String(b.completed_at || b.started_at || "").localeCompare(String(a.completed_at || a.started_at || ""))
        )
        .slice(0, limit);
      return NextResponse.json({ attempts: batch });
    }

    // All attempts — admin/creator overview (dashboard). Same rule as above:
    // participants only get their own via ?mine=true.
    const sessionAll = await getSessionUser(request);
    if (!sessionAll || sessionAll.role !== "admin") {
              return userError("forbidden");
    }
    return NextResponse.json({ attempts: allAttempts.slice(0, limit) });
  } catch {
    return NextResponse.json(
      { error: "Failed to fetch attempts" },
      { status: 500 }
    );
  }
}

/**
 * POST /api/attempts — Save a guest attempt server-side
 * Guests can't write to localStorage on the creator's machine, so we save
 * attempts to a server file so the quiz creator can see them.
 */
export async function POST(request: NextRequest) {
  try {
    // Abuse cap: attempt writes hit the filesystem on every join/submit.
    const throttle = checkThrottle(request, "attempt-write", 60, 60_000);
    if (throttle.blocked) {
      return NextResponse.json(
        { error: throttle.message },
        { status: 429, headers: { "Retry-After": String(throttle.retryAfterSeconds) } }
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
    }
    const {
      quiz_id,
      participant_name,
      score_percentage,
      correct_answers,
      total_questions,
      time_taken_seconds,
      status,
      completed_at,
      answers,
    } = body;
    // A practice run from Test quizzes is still recorded, but it never counts
    // against the quiz's attempt limit: it is a trial, not a sitting.

    if (!quiz_id || typeof quiz_id !== "string") {
      return userError("invalid_request", {
        message: "We couldn't tell which quiz this attempt belongs to. Reopen the quiz link and try again.",
      });
    }
    const safeQuizId = quiz_id.trim().slice(0, 120);
    if (!safeQuizId) {
      return userError("invalid_request", {
        message: "We couldn't tell which quiz this attempt belongs to. Reopen the quiz link and try again.",
      });
    }

    // Record who took the quiz when logged in (session cookie may be present)
    let participantEmail: string | null = null;
    try {
      const session = await getSessionUser(request);
      if (session) participantEmail = session.email;
    } catch { /* guests stay anonymous */ }

    // ── Duplicate-submission guard ──────────────────────────
    // A logged-in student gets ONE completed attempt per quiz. Retakes would
    // let them keep their best score (and spam the leaderboard).
    const practice = (body as { practice?: unknown }).practice === true;
    if (participantEmail && !practice && status !== "in_progress") {
      // Honour the quiz's own attempt limit instead of assuming one sitting:
      // a quiz set to 3 attempts used to lock the student out after the first.
      const { readServerQuizzes } = await import("@/lib/data");
      const quiz = readServerQuizzes().find((q) => q.id === safeQuizId);
      const allowed = Math.max(1, Number(quiz?.max_attempts) || 1);
      const completed = readServerAttempts().filter(
        (a) =>
          a.quiz_id === safeQuizId &&
          a.participant_email === participantEmail &&
          a.status === "completed"
      );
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

    // ── Resume an unfinished attempt instead of minting a new one ──
    // A student who joined, refreshed (or lost connection) and comes back
    // must resume the SAME attempt with its ORIGINAL start time. Otherwise:
    //   (a) the page starts a fresh timer for time already spent, and
    //   (b) the abandoned in_progress row lingers as a 0% phantom in
    //       My attempts and the creator's roster.
    if (status === "in_progress") {
      const attemptsNow = readServerAttempts();
      const resumable = attemptsNow.find(
        (a) =>
          a.quiz_id === safeQuizId &&
          a.status === "in_progress" &&
          (participantEmail
            ? a.participant_email === participantEmail
            : a.participant_name === (participant_name || "Anonymous") && !a.participant_email)
      );
      if (resumable) {
        // Refresh the display name (they may have typed a different one)
        resumable.participant_name = clampStr(participant_name, 80) || resumable.participant_name;
        if (participantEmail && !resumable.participant_email) {
          resumable.participant_email = participantEmail;
        }
        if (!persistAttempt(resumable)) {
          return NextResponse.json(
            {
              error:
                "Your attempt wasn't saved. Nothing was recorded — please try again in a moment.",
              code: "storage_unavailable",
              not_persisted: true,
            },
            { status: 507 }
          );
        }
        return NextResponse.json({ attempt: resumable, resumed: true });
      }
    }

    // A caller that omits `status` is either an older client posting a finished
    // attempt (it carries the score it computed) or a joiner that only knows
    // the quiz. Defaulting every bare post to "completed" minted a 0% phantom
    // row at join time, which then matched the duplicate guard and locked the
    // student out of their own submission (409 "already taken this quiz").
    const hasCompletionEvidence =
      completed_at != null ||
      score_percentage !== undefined ||
      correct_answers !== undefined ||
      total_questions !== undefined;
    const attemptStatus = ["completed", "in_progress", "timed_out", "abandoned"].includes(status)
      ? status
      : hasCompletionEvidence
        ? "completed"
        : "in_progress";

    // Database mode: create the quiz_attempts ROW here. The submit route grades
    // by UPDATING that row, so when only a file record existed the update
    // matched zero rows and the score fell back to an unwritable file.
    if (!isLocalRequest(request)) {
      const { createAdminClient } = await import("@/lib/supabase/server");
      const admin = await createAdminClient();
      if (admin) {
        // The file store keys a past-question quiz as "pq-…" while
        // quiz_attempts.quiz_id is a uuid. Map the id so an attempt started
        // from a file-store quiz still finds its database row.
        const storeQuizId = dbQuizId(safeQuizId);
        const session = await getSessionUser(request).catch(() => null);
        // The attempt must belong to the signed-in account, or it never shows
        // in "My attempts" and the duplicate guard never sees it.
        const participantId = session ? await resolveParticipantId(admin, session) : null;
        const name = clampStr(participant_name, 80) || "Anonymous";

        if (attemptStatus === "in_progress") {
          const resumeQuery = admin
            .from("quiz_attempts")
            .select("*")
            .eq("quiz_id", storeQuizId)
            .eq("status", "in_progress")
            .limit(1);
          const { data: resumable } = participantId
            ? await resumeQuery.eq("participant_id", participantId)
            : await resumeQuery.eq("participant_name", name).is("participant_id", null);
          if (resumable && resumable[0]) {
            return NextResponse.json({ attempt: resumable[0], resumed: true });
          }
          // Rows written before their session resolved to a profile id sit
          // unowned. Claim the one this account clearly created and resume it,
          // rather than leaving a phantom and minting a second attempt.
          if (participantId) {
            const { data: claimed } = await admin
              .from("quiz_attempts")
              .update({ participant_id: participantId })
              .eq("quiz_id", storeQuizId)
              .eq("status", "in_progress")
              .eq("participant_name", name)
              .is("participant_id", null)
              .select();
            if (claimed && claimed[0]) {
              return NextResponse.json({ attempt: claimed[0], resumed: true });
            }
          }
        }

        // Enforce the quiz's attempt limit against the rows that actually
        // exist. The guard above reads the FILE store, which is empty on a
        // serverless host, so a student could retake a one-attempt quiz by
        // simply reopening it — the limit was never checked against Postgres.
        if (participantId && !practice) {
          const { data: quizRow } = await admin
            .from("quizzes")
            .select("max_attempts")
            .eq("id", storeQuizId)
            .maybeSingle();
          const allowed = Math.max(1, Number(quizRow?.max_attempts) || 1);
          const { count: completedCount } = await admin
            .from("quiz_attempts")
            .select("id", { count: "exact", head: true })
            .eq("quiz_id", storeQuizId)
            .eq("participant_id", participantId)
            .in("status", ["completed", "timed_out"]);
          if ((completedCount ?? 0) >= allowed) {
            return NextResponse.json(
              {
                error:
                  allowed > 1
                    ? `You have used all ${allowed} attempts for this quiz.`
                    : "You have already taken this quiz.",
                duplicate: true,
              },
              { status: 409 }
            );
          }
        }

        const { data: created, error: insertError } = await admin
          .from("quiz_attempts")
          .insert({
            quiz_id: storeQuizId,
            participant_id: participantId,
            participant_name: name,
            total_questions: clampInt(total_questions, 0, 1000, 0),
            status: "in_progress",
          })
          .select()
          .single();

        if (!insertError && created) {
          return NextResponse.json({ attempt: created });
        }

        // A foreign-key failure means the quiz id is stale (deleted, or a
        // bogus link) — that is a "not found", not a storage outage, and the
        // user must not be shown the raw Postgres constraint text.
        const raw = insertError?.message || "";
        if (/foreign key|violates/i.test(raw)) {
          console.error("[attempts.create] quiz lookup failed:", raw);
          return userError("not_found", {
            message:
              "We couldn't start this attempt because the quiz no longer exists. Ask the quiz owner for a fresh link.",
            extra: { not_persisted: true },
          });
        }
        return serverError("attempts.create", insertError, {
          code: "storage_unavailable",
          message:
            "Your attempt wasn't started. Nothing was recorded — please try again in a moment.",
        });
      }
      if (isEphemeralHost()) {
        return userError("storage_unavailable", {
          message:
            "This quiz can't record attempts right now because no database is connected. Please try again later or contact your administrator.",
          extra: { not_persisted: true },
        });
      }
    }

    const attempt = {
      id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      quiz_id: safeQuizId,
      participant_id: null,
      participant_email: participantEmail,
      participant_name: clampStr(participant_name, 80) || "Anonymous",
      started_at: clampDate(completed_at) || new Date().toISOString(),
      completed_at: clampDate(completed_at) || new Date().toISOString(),
      time_taken_seconds: clampInt(time_taken_seconds, 0, 24 * 60 * 60, 0) || null,
      total_questions: clampInt(total_questions, 0, 1000, 0),
      correct_answers: clampInt(correct_answers, 0, 1000, 0),
      score_percentage: clampInt(score_percentage, 0, 100, 0),
      // Marks are not question counts: a 2-mark item made this record claim
      // "1 of 1" for a question worth 2. Only the graded submit route can
      // compute real marks, so anything a client sends here stays clamped and
      // defaults to zero.
      marks_earned: clampInt(body.marks_earned, 0, 1000, 0),
      marks_total: clampInt(body.marks_total, 0, 1000, clampInt(total_questions, 0, 1000, 0)),
      status: attemptStatus,
      answers: answers || null, // question_id → selected answer, for review
      created_at: new Date().toISOString(),
    };

    // Replace an existing row with the same id (in_progress → completed on
    // resubmit) so My attempts doesn't show a 0% twin next to the real one.
    // For timed-out markers (which mint a fresh client id) also retire any
    // leftover in_progress row for the same participant + quiz.
    if (!persistAttempt(attempt, true)) {
      return NextResponse.json(
        {
          error:
            "Your attempt wasn't saved. Nothing was recorded — please try again in a moment.",
          code: "storage_unavailable",
          not_persisted: true,
        },
        { status: 507 }
      );
    }

    return NextResponse.json({ attempt });
  } catch (error) {
    return serverError("attempts.create", error, {
      message: "Your attempt wasn't saved. Please try again — your answers stay on screen.",
    });
  }
}
