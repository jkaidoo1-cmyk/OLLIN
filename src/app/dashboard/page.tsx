"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { isLocalMode, getLocalAttempts, getLocalUser } from "@/lib/local";
import { SkeletonText, SkeletonStats } from "@/components/Skeleton";
import { useResource, warmResource } from "@/lib/prefetch";
import { recallSession } from "@/lib/offline-session";
import { loadQuizzes } from "@/lib/quizzes-sync";
import { Quiz, QuizAttempt } from "@/lib/types";
import { Plus, ArrowRight, ArrowUpRight, ClipboardList } from "lucide-react";

const statDot = ["#1f9d63", "#3b6fd4", "#e9a13b", "#1f9d63"];

/**
 * Attempts for a whole dashboard in one request.
 *
 * The attempts API permits a quiz's host (or an admin), and each request costs
 * 1-2s end to end, so asking per quiz made a ten-quiz dashboard take twenty
 * seconds. Non-uuid ids (file-mode legacy rows) can't be batched and keep the
 * old per-quiz path.
 */
async function fetchAttemptsFor(quizList: Quiz[]): Promise<QuizAttempt[]> {
  const collected: QuizAttempt[] = [];
  const seen = new Set<string>();
  const collect = (list: QuizAttempt[]) => {
    for (const a of list) {
      if (!seen.has(a.id)) {
        collected.push(a);
        seen.add(a.id);
      }
    }
  };
  // The batch form accepts any quiz id, including the file-store "pq-…" and
  // "local-quiz-…" ids. Asking one quiz at a time made a host with a hundred
  // past papers wait a hundred round trips before the page left its skeleton.
  const ids = quizList.map((q) => q.id).filter(Boolean);
  const CHUNK = 40;
  for (let i = 0; i < ids.length; i += CHUNK) {
    const chunk = ids.slice(i, i + CHUNK);
    try {
      const res = await fetch(`/api/attempts?quiz_ids=${chunk.map(encodeURIComponent).join(",")}`);
      if (res.ok) collect((await res.json()).attempts || []);
    } catch { /* attempts are a nice-to-have; the quiz list still renders */ }
  }
  return collected;
}

type DashboardData = { userName: string; quizzes: Quiz[]; attempts: QuizAttempt[] };

export default function DashboardPage() {
  const [code, setCode] = useState("");
  const router = useRouter();

  // Cached under "dashboard": coming back from another page paints the last
  // copy at once and refreshes it in the background, so the page never shows
  // its skeleton again for the same session.
  const fetchDashboard = useCallback(async (): Promise<DashboardData> => {
    if (isLocalMode()) {
      const localUser = getLocalUser();
      // Warmed on layout mount — typically already resolved at first paint.
      // Only quizzes this user hosts, same rule as the deployed branch.
      const quizList = (await loadQuizzes()).filter((q) => !localUser || q.host_id === localUser.id);
      const attempts: QuizAttempt[] = [];
      for (const q of quizList) {
        attempts.push(...getLocalAttempts(q.id));
      }
      const seenIds = new Set(attempts.map((a) => a.id));
      for (const a of await fetchAttemptsFor(quizList)) {
        if (!seenIds.has(a.id)) {
          attempts.push(a);
          seenIds.add(a.id);
        }
      }
      return {
        userName: localUser ? localUser.full_name.split(" ")[0] : "",
        quizzes: quizList,
        attempts,
      };
    }

    // Deployed: the app's own signed session cookie is the session. Checking
    // Supabase auth first bounced every signed-in student back to /login, so
    // signing in looked like the site hanging and then looping.
    let me: { id: string; email?: string | null; full_name?: string | null } | null = null;
    let unreachable = false;
    try {
      // The layout asks the same question on mount; the warm cache means this
      // resolves without a second round trip.
      const data = await warmResource<{ ok: boolean; user?: { id: string; email?: string | null; full_name?: string | null } }>("me", async () => {
        const res = await fetch("/api/auth/me");
        const body = await res.json().catch(() => ({}));
        return { ok: res.ok, ...body };
      });
      if (data?.ok && data.user) me = data.user;
      unreachable = typeof navigator !== "undefined" && navigator.onLine === false;
    } catch { unreachable = true; }

    if (!me && unreachable) {
      // Offline: the account remembered on this device is the one whose
      // cached quizzes and attempts are on it. Show them instead of a login
      // screen that cannot sign anyone in.
      const known = recallSession();
      if (known) {
        me = { id: known.id, email: known.email, full_name: known.full_name };
      }
    }

    if (!me) {
      router.push("/login");
      return { userName: "", quizzes: [], attempts: [] };
    }

    // "My quizzes" are the ones this session hosts. One list request, then
    // one batched attempts request — not a request per quiz.
    // The layout already warmed this list on mount, so this usually resolves
    // without another 1-2s round trip.
    let quizList: Quiz[] = [];
    try {
      const list = await loadQuizzes();
      quizList = list.filter((q) => q.host_id === me!.id);
    } catch { /* render the empty state rather than a redirect */ }

    return {
      userName: (me.full_name || me.email || "").split(" ")[0],
      quizzes: quizList,
      attempts: await fetchAttemptsFor(quizList),
    };
  }, [router]);

  const { data, loading } = useResource<DashboardData>("dashboard", fetchDashboard);
  const quizzes = data?.quizzes ?? [];
  const allAttempts = data?.attempts ?? [];
  const userName = data?.userName ?? "";

  const joinQuiz = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = code.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
    if (!clean) return;
    setCode("");
    router.push(`/quiz/${clean}`);
  };

  // Derived stats
  const publishedCount = quizzes.filter((q) => q.status === "published").length;
  const totalParticipants = allAttempts.length;
  const avgScore = totalParticipants > 0
    ? Math.round(allAttempts.reduce((s, a) => s + a.score_percentage, 0) / totalParticipants)
    : 0;
  const passCount = allAttempts.filter((a) => a.score_percentage >= 60).length;
  const passRate = totalParticipants > 0 ? Math.round((passCount / totalParticipants) * 100) : 0;

  // Per-quiz stats
  const quizStats = quizzes.map((quiz) => {
    const completed = allAttempts.filter((a) => a.quiz_id === quiz.id && a.status === "completed");
    const avg = completed.length > 0
      ? Math.round(completed.reduce((s, a) => s + a.score_percentage, 0) / completed.length)
      : 0;
    return { quiz, attempts: completed.length, avgScore: avg };
  });

  if (loading) {
    return (
      <div className="pt-3 space-y-4" aria-busy="true">
        <SkeletonText className="h-9 w-40" />
        <SkeletonText className="h-14 w-full" />
        <SkeletonText className="h-40 w-full" />
        <SkeletonStats />
      </div>
    );
  }

  return (
    <div className="pt-2">
      <div className="lg:grid lg:grid-cols-[1.15fr_0.85fr] lg:gap-6 lg:items-center">
      {/* Greeting */}
      <div>
        <h1 className="greeting">Hi{userName ? `, ${userName}` : " there"}</h1>
        <p className="greeting-sub">Make a quiz, or jump into one with a code.</p>
      </div>

      {/* Join by code */}
      <form onSubmit={joinQuiz} className="join-pill mt-4 lg:mt-0 lg:col-start-2 lg:w-full">
        <input
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder="Enter quiz code"
          aria-label="Quiz code"
          maxLength={9}
        />
        <button type="submit" disabled={!code.trim()}>Join</button>
      </form>
      </div>

      <div className="mt-5 space-y-5 lg:grid lg:grid-cols-[1.15fr_0.85fr] lg:gap-6 lg:items-start">
      {/* Create */}
      <Link href="/dashboard/create" className="hero-card block no-underline lg:col-start-1 lg:row-start-1">
        <h2>Create a new quiz</h2>
        <p>Add questions, set a pass mark and share it in seconds.</p>
        <span className="hero-btn">
          <Plus className="w-4 h-4" />
          New quiz
        </span>
      </Link>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3 lg:col-start-2 lg:row-start-1">
        {[
          { label: "Quizzes published", value: publishedCount, dot: statDot[0] },
          { label: "Total attempts", value: totalParticipants, dot: statDot[1] },
          { label: "Avg score", value: totalParticipants > 0 ? `${avgScore}%` : "—", dot: statDot[2] },
          { label: "Pass rate", value: totalParticipants > 0 ? `${passRate}%` : "—", dot: statDot[3] },
        ].map((stat) => (
          <div key={stat.label} className="stat-tile">
            <span className="stat-dot" style={{ background: stat.dot }} />
            <p className="stat-value">{stat.value}</p>
            <p className="stat-label">{stat.label}</p>
          </div>
        ))}
      </div>

      {/* My quizzes */}
      <div className="lg:col-start-1 lg:row-start-2">
        <div className="section-head">
          <h2>My quizzes</h2>
          <Link href="/dashboard/quizzes" className="section-link">
            View all <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        {quizzes.length === 0 ? (
          <Link href="/dashboard/create" className="list-row app-card no-underline">
            <span className="tile-icon">
              <ClipboardList className="w-5 h-5" />
            </span>
            <span className="flex-1 min-w-0">
              <span className="block text-sm font-bold text-[var(--ink)]">No quizzes yet</span>
              <span className="block text-xs text-[var(--ink-muted)]">Create your first quiz to see it here</span>
            </span>
            <ArrowRight className="w-4 h-4 text-[var(--ink-muted)] shrink-0" />
          </Link>
        ) : (
          <div className="list-card">
            {quizzes.slice(0, 4).map((quiz) => {
              const stats = quizStats.find((s) => s.quiz.id === quiz.id);
              return (
                <Link
                  key={quiz.id}
                  href={`/dashboard/quizzes/${quiz.id}`}
                  className="list-row no-underline"
                >
                  <span className="tile-icon">
                    <ClipboardList className="w-5 h-5" />
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-bold text-[var(--ink)] truncate">{quiz.title}</span>
                    <span className="block text-xs text-[var(--ink-muted)]">
                      {stats?.attempts || 0} attempt{stats?.attempts === 1 ? "" : "s"} · {quiz.share_code}
                    </span>
                  </span>
                  <ArrowUpRight className="w-4 h-4 text-[var(--ink-faint)] shrink-0" />
                </Link>
              );
            })}
            {quizzes.length > 4 && (
              <Link href="/dashboard/quizzes" className="list-row justify-center no-underline">
                <span className="text-xs font-semibold text-[var(--primary)]">
                  View all {quizzes.length} quizzes
                </span>
              </Link>
            )}
          </div>
        )}
      </div>

      {/* Performance */}
      {quizStats.some((s) => s.attempts > 0) && (
        <div className="lg:col-start-2 lg:row-start-2">
          <div className="section-head">
            <h2>Performance</h2>
          </div>
          <div className="app-card space-y-4">
            {quizStats
              .filter((s) => s.attempts > 0)
              .map((s) => (
                <div key={s.quiz.id}>
                  <div className="flex items-center justify-between mb-1.5 gap-3">
                    <Link
                      href={`/dashboard/quizzes/${s.quiz.id}`}
                      className="text-xs font-semibold text-[var(--ink)] hover:text-[var(--primary)] no-underline truncate"
                    >
                      {s.quiz.title}
                    </Link>
                    <span className="text-xs font-bold text-[var(--ink)]">{s.avgScore}%</span>
                  </div>
                  <div className="progress-bar">
                    <div className="progress-bar-fill" style={{ width: `${s.avgScore}%` }} />
                  </div>
                  <p className="text-[11px] text-[var(--ink-faint)] mt-1">
                    {s.attempts} attempt{s.attempts !== 1 ? "s" : ""}
                  </p>
                </div>
              ))}
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
