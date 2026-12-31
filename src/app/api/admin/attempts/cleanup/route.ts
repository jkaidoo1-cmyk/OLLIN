import { NextRequest, NextResponse } from "next/server";
import { getSessionAdmin } from "@/lib/session";
import { readServerAttempts, updateServerAttempts } from "@/lib/data";
import { isLocalRequest } from "@/lib/server-host";
import type { QuizAttempt } from "@/lib/types";

/**
 * Admin maintenance: abandoned in_progress attempts.
 *
 * A student who opens a quiz and never submits leaves an in_progress row
 * behind. These phantoms clutter My attempts, the creator's roster and the
 * leaderboard data with 0% entries. Anything still in_progress after 24h
 * can never be submitted (the time limit + grace period long expired), so
 * it is safely abandoned and can be purged.
 *
 * On a deployed host attempts live in quiz_attempts (Postgres); the file
 * store is only a dev convenience and is empty/read-only there. Both GET and
 * DELETE read the database first and fall back to the file store only when
 * no database client is available.
 *
 * GET    — preview: how many rows are stale, with a small breakdown.
 * DELETE — purge every stale row; returns the new totals.
 */

const STALE_AFTER_MS = 24 * 60 * 60 * 1000; // one day

/** File-mode rows may also carry a created_at timestamp. */
type AttemptRow = QuizAttempt & { created_at?: string | null };

type DbAttemptRow = {
  id: string;
  quiz_id: string;
  participant_name: string | null;
  started_at: string | null;
  created_at?: string | null;
};

function findStale(attempts: AttemptRow[], now = Date.now()) {
  return attempts.filter(
    (a) =>
      a.status === "in_progress" &&
      (() => {
        const ts = a.started_at || a.created_at;
        const ms = ts ? new Date(ts).getTime() : NaN;
        return !Number.isNaN(ms) && now - ms > STALE_AFTER_MS;
      })()
  );
}

async function getDbClient() {
  const { createAdminClient } = await import("@/lib/supabase/server");
  return createAdminClient().catch(() => null);
}

async function readStaleDb(db: NonNullable<Awaited<ReturnType<typeof getDbClient>>>) {
  const cutoff = new Date(Date.now() - STALE_AFTER_MS).toISOString();
  const { data, error } = await db
    .from("quiz_attempts")
    .select("id, quiz_id, participant_name, started_at, created_at")
    .eq("status", "in_progress")
    .lt("started_at", cutoff)
    .order("started_at", { ascending: true })
    .limit(500);
  if (error) throw error;
  return (data || []) as DbAttemptRow[];
}

export async function GET(request: NextRequest) {
  const admin = await getSessionAdmin(request);
  if (!admin) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }
  try {
    if (!isLocalRequest(request)) {
      const db = await getDbClient();
      if (db) {
        const stale = await readStaleDb(db);
        const { count, error } = await db
          .from("quiz_attempts")
          .select("id", { count: "exact", head: true })
          .eq("status", "in_progress");
        if (error) throw error;
        return NextResponse.json({
          stale_count: stale.length,
          in_progress_count: count ?? 0,
          stale: stale.map((a) => ({
            id: a.id,
            quiz_id: a.quiz_id,
            participant_name: a.participant_name,
            participant_email: null,
            started_at: a.started_at || a.created_at || null,
          })),
        });
      }
    }

    const attempts = readServerAttempts();
    const stale = findStale(attempts);
    const inProgress = attempts.filter((a) => a.status === "in_progress");
    return NextResponse.json({
      stale_count: stale.length,
      in_progress_count: inProgress.length,
      stale: stale.map((a) => ({
        id: a.id,
        quiz_id: a.quiz_id,
        participant_name: a.participant_name,
        participant_email: a.participant_email || null,
        started_at: a.started_at || a.created_at || null,
      })),
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to scan attempts" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const admin = await getSessionAdmin(request);
  if (!admin) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }
  try {
    if (!isLocalRequest(request)) {
      const db = await getDbClient();
      if (db) {
        const stale = await readStaleDb(db);
        const staleIds = stale.map((a) => a.id);
        let removedIds: string[] = [];
        if (staleIds.length) {
          // attempt_answers rows cascade with the attempt.
          for (let i = 0; i < staleIds.length; i += 100) {
            const chunk = staleIds.slice(i, i + 100);
            const { data: deleted, error } = await db
              .from("quiz_attempts")
              .delete()
              .in("id", chunk)
              .select("id");
            if (error) throw error;
            removedIds.push(...((deleted || []) as Array<{ id: string }>).map((r) => r.id));
          }
        }
        const { count, error: countError } = await db
          .from("quiz_attempts")
          .select("id", { count: "exact", head: true });
        if (countError) throw countError;
        return NextResponse.json({
          removed: removedIds.length,
          remaining_attempts: count ?? 0,
          removed_ids: removedIds,
        });
      }
    }

    let removedIds: string[] = [];
    let remaining = 0;
    updateServerAttempts((attempts) => {
      const stale = findStale(attempts);
      remaining = attempts.length - stale.length;
      if (!stale.length) return attempts;
      const staleIds = new Set(stale.map((a) => a.id));
      removedIds = [...staleIds];
      return attempts.filter((a) => !staleIds.has(a.id));
    });
    return NextResponse.json({
      removed: removedIds.length,
      remaining_attempts: remaining,
      removed_ids: removedIds,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to purge attempts" },
      { status: 500 }
    );
  }
}
