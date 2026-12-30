"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { getCurrentUser } from "@/lib/current-user";
import { Quiz, Course } from "@/lib/types";
import { SkeletonList } from "@/components/Skeleton";
import { QuizViewSwitcher } from "@/components/QuizViewSwitcher";
import { useResource } from "@/lib/prefetch";
import { loadQuizzes } from "@/lib/quizzes-sync";
import { fetchAndSaveQuizBundle, warmQuizPage } from "@/lib/offline-quiz";
import { courseKey } from "@/lib/course-siblings";
import { BookOpen, ChevronDown, Clock, Play, Search, Share2, Check } from "lucide-react";

interface CourseWithQuizzes {
  course: Course;
  quizzes: Quiz[];
}

/**
 * Test quizzes — admin-saved quizzes for the student's courses.
 * All data is read from the server APIs (single source of truth):
 *   - /api/saved-quizzes  → quiz ↔ course links saved by the admin
 *   - /api/courses        → courses, filtered by the student's year
 *   - /api/quizzes        → quiz metadata (title, code, time limit)
 */

/**
 * Group admin-saved quiz links under the courses this student may see.
 * Pure, so the cached paint and the delta refresh build the same list.
 *
 * A shared course is stored once per class (General Psychology is CE 251 for
 * Computer Science, CH 251 for Chemistry, and so on), and a saved quiz is
 * linked to every one of those rows. Rendering the rows as they come listed
 * the same course once per class — the whole cohort's copies instead of the
 * student's own courses — so the copies are merged back into one course and
 * labelled with the code of the student's own class when it is known.
 */
function buildCourseGroups(
  savedLinks: Array<{ quiz_id: string; course_id: string }>,
  allCourses: Course[],
  allQuizzes: Quiz[],
  studentYear: number | null,
  studentProgramId: string | null,
  studentSemester: number | null
): CourseWithQuizzes[] {
  // Filter courses by the student's current year. The year comes from the
  // account on the server: reading the browser mirror meant a signed-in
  // student who changed class kept seeing the quizzes of their old year,
  // because the mirror is only written in local mode.
  const yearCourses = studentYear
    ? allCourses.filter((c) => !c.year || c.year === studentYear)
    : allCourses;

  // A course belongs to the classes that are offering it in their term. The
  // catalogue stores one row per class per term, so a row for another class is
  // a course this student is not sitting: Mine Machinery and Chemical
  // Thermodynamics were showing to Computer Science students for that reason.
  // When the class has no rows for the term (a class the catalogue has not
  // imported yet) nothing is hidden — an empty list would be worse.
  const myRows = studentProgramId
    ? allCourses.filter((c) => c.program_id === studentProgramId)
    : [];
  const myYearRows = myRows.filter(
    (c) => studentYear == null || c.year == null || c.year === studentYear
  );

  let visible = yearCourses;
  if (studentProgramId && myYearRows.length) {
    visible = visible.filter((c) => !c.program_id || c.program_id === studentProgramId);
    // A class sits one semester at a time: the other semester's courses are
    // next term's work, not this term's. Once the class is known for this
    // year its term is trusted even when it has no rows for that semester yet
    // — showing last semester's courses instead is the mistake being fixed.
    if (studentSemester != null) {
      visible = visible.filter((c) => !c.semester || c.semester === studentSemester);
    }
  }

  // Group admin-saved quizzes under their courses
  const quizById = new Map(allQuizzes.map((q) => [q.id, q]));
  const courseMap = new Map<string, Quiz[]>();
  for (const link of savedLinks) {
    const quiz = quizById.get(link.quiz_id);
    if (!quiz || quiz.status === "draft") continue;
    if (!courseMap.has(link.course_id)) courseMap.set(link.course_id, []);
    courseMap.get(link.course_id)!.push(quiz);
  }

  // One entry per course: the class copies are the same course, not extra ones.
  // Copies are merged by course rather than dropped, because a class whose own
  // rows were never imported still has to reach its quizzes.
  const groups = new Map<string, CourseWithQuizzes>();
  for (const course of visible) {
    const quizzes = courseMap.get(course.id);
    if (!quizzes || quizzes.length === 0) continue;

    const key = `${courseKey(course.name)}|${course.year ?? ""}|${course.semester ?? ""}`;
    const group = groups.get(key);
    if (!group) {
      groups.set(key, { course, quizzes: [...quizzes] });
      continue;
    }
    // The row that belongs to the student's own class labels the course; any
    // other copy stands in only when their class is unknown or has no row.
    if (studentProgramId && course.program_id === studentProgramId && group.course.program_id !== studentProgramId) {
      group.course = course;
    }
    group.quizzes.push(...quizzes);
  }

  // A quiz can be linked to several of the class rows merged above, so keep it
  // once — but by id, never by title: two different papers of one subject can
  // carry the same title, and both belong to the student.
  const result: CourseWithQuizzes[] = [];
  for (const group of groups.values()) {
    const seen = new Set<string>();
    const unique = group.quizzes.filter((quiz) => {
      if (seen.has(quiz.id)) return false;
      seen.add(quiz.id);
      return true;
    });
    result.push({ course: group.course, quizzes: unique });
  }
  return result;
}

export default function TestQuizzesPage() {
  // coursesWithQuizzes is derived below via useMemo
  // One course open at a time, like the quizzes dashboard: a long study list
  // reads as a few course rows instead of every quiz at once.
  const [openCourseId, setOpenCourseId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [sharedId, setSharedId] = useState<string | null>(null);

  /** Share a quiz with friends: native share sheet on phones, clipboard fallback. */
  const shareQuiz = async (quiz: Quiz) => {
    const url = `${window.location.origin}/quiz/${quiz.share_code}`;
    // Friends don't need accounts — the quiz link opens in guest mode.
    const shareData: ShareData = {
      title: quiz.title,
      text: `Take my quiz on OLLIN: ${quiz.title} — code ${quiz.share_code}`,
      url,
    };
    if (typeof navigator !== "undefined" && "share" in navigator) {
      try {
        await navigator.share(shareData);
        return; // shared through the native sheet (WhatsApp, etc.)
      } catch (err) {
        if ((err as Error)?.name === "AbortError") return; // user cancelled
        // share failed for another reason — fall through to copy
      }
    }
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // Clipboard API unavailable (insecure context) — legacy fallback.
      const ta = document.createElement("textarea");
      ta.value = url;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    setSharedId(quiz.id);
    setTimeout(() => setSharedId(null), 2000);
  };

  type SavedLink = { quiz_id: string; course_id: string };

  const { data: quizzes, loading: quizzesLoading } = useResource<Quiz[]>(
    "quizzes",
    async () => loadQuizzes()
  );
  const { data: savedLinks, loading: savedLoading } = useResource<SavedLink[]>(
    "saved-quizzes",
    async () => {
      const res = await fetch("/api/saved-quizzes?mine=1");
      const data = await res.json().catch(() => ({ saved: [] }));
      return data.saved || [];
    }
  );
  const { data: courses, loading: coursesLoading } = useResource<Course[]>(
    "courses",
    async () => {
      // `mine=1` narrows the list on the server to the caller's own class and
      // term, so the page cannot fall back to another class's courses when the
      // browser's copy of the account lacks a programme.
      const res = await fetch("/api/courses?mine=1");
      const data = await res.json().catch(() => ({ courses: [] }));
      return data.courses || [];
    }
  );

  const [year, setYear] = useState<number | null>(null);
  const [programId, setProgramId] = useState<string | null>(null);
  const [semester, setSemester] = useState<number | null>(null);
  useEffect(() => {
    let alive = true;
    getCurrentUser()
      .then((u) => {
        if (alive) {
          setYear(u?.currentYear ?? null);
          setProgramId(u?.programId ?? null);
          setSemester(u?.currentSemester ?? null);
        }
      })
      .catch(() => {
        if (alive) {
          setYear(null);
          setProgramId(null);
          setSemester(null);
        }
      });
    return () => {
      alive = false;
    };
  }, []);

  const loading = quizzesLoading || savedLoading || coursesLoading;

  const coursesWithQuizzes = useMemo(
    () =>
      loading
        ? []
        : buildCourseGroups(
            savedLinks || [],
            courses || [],
            quizzes || [],
            year,
            programId,
            semester
          ),
    [loading, savedLinks, courses, quizzes, year, programId, semester]
  );

  // Save each listed quiz on this device, so the whole study list can be
  // opened, taken and marked with no connection. Guests get a 401 from the
  // bundle endpoint and simply keep the online-only behaviour.
  useEffect(() => {
    if (loading) return;
    let cancelled = false;
    const codes = coursesWithQuizzes
      .flatMap((c) => c.quizzes.map((q) => q.share_code))
      .filter(Boolean);
    // The bundle is the paper; the warmed screen is the link that opens it.
    // Without both, tapping a quiz from this list offline reaches the offline
    // notice instead of the quiz, so each listed quiz keeps both. Every listed
    // quiz is kept: a student who loses their connection must reach the paper
    // they can see, not only the first few. Storage makes the room by dropping
    // the oldest papers when the device is full.
    const unique = [...new Set(codes)];

    (async () => {
      for (const quizCode of unique) {
        if (cancelled || navigator.onLine === false) return;
        if (await fetchAndSaveQuizBundle(quizCode)) warmQuizPage(quizCode);
        // Let the page paint between papers, so the list stays usable while
        // the device fills up.
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [loading, coursesWithQuizzes]);

  // One section per course. A search narrows the quizzes inside each section
  // instead of flattening the courses away.
  const searching = searchQuery.trim().length > 0;
  const sections = coursesWithQuizzes
    .map(({ course, quizzes }) => ({
      course,
      quizzes: searching
        ? quizzes.filter((q) => q.title.toLowerCase().includes(searchQuery.trim().toLowerCase()))
        : quizzes,
    }))
    .filter((s) => s.quizzes.length > 0);

  return (
    <div className="pt-2">
      <div className="flex items-start justify-between gap-3 mb-5">
        <div className="min-w-0">
          <h1 className="greeting">Test quizzes</h1>
          <p className="greeting-sub">
            Take quizzes available in your courses.
          </p>
        </div>
        <QuizViewSwitcher />
      </div>

      {loading ? (
        <SkeletonList rows={3} rowClass="h-24" />
      ) : coursesWithQuizzes.length === 0 ? (
        <div className="app-card py-12 text-center">
          <span className="tile-icon mx-auto mb-3">
            <BookOpen className="w-5 h-5" />
          </span>
          <p className="text-sm font-bold text-[var(--ink)]">No quizzes available yet</p>
          <p className="text-xs text-[var(--ink-muted)] mt-1 max-w-xs mx-auto">
            Check back later — quizzes will appear here when published for your courses.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Search */}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#999]" />
            <input
              type="text"
              placeholder="Search quizzes..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="input-field pl-9 text-sm"
            />
          </div>

          {sections.length === 0 ? (
            <div className="app-card py-10 text-center">
              <p className="text-sm font-semibold text-[var(--ink)]">No quizzes found</p>
            </div>
          ) : (
            <div className="space-y-3">
              {sections.map(({ course, quizzes }) => {
                const open = searching || openCourseId === course.id;
                return (
                  <div key={course.id} className="app-card overflow-hidden p-0">
                    <button
                      type="button"
                      onClick={() => {
                        if (!searching) setOpenCourseId(open ? null : course.id);
                      }}
                      aria-expanded={open}
                      className="w-full flex items-center gap-3 p-4 text-left"
                    >
                      <span className="tile-icon">
                        <BookOpen className="w-5 h-5" />
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="block text-sm font-bold text-[var(--ink)] truncate">
                          {course.code ? `${course.code} — ${course.name}` : course.name}
                        </span>
                        <span className="block text-xs text-[var(--ink-muted)]">
                          {quizzes.length} quiz{quizzes.length === 1 ? "" : "es"}
                        </span>
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 shrink-0 text-[var(--ink-faint)] transition-transform ${open ? "rotate-180" : ""}`}
                      />
                    </button>

                    {open && (
                      <div className="border-t border-[var(--border)] p-3 space-y-2">
                        {quizzes.map((quiz) => (
                          <div
                            key={quiz.id}
                            className="rounded-xl border border-[var(--border)] p-3"
                          >
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="flex-1 min-w-0 text-sm font-bold text-[var(--ink)] truncate">
                                {quiz.title}
                              </p>
                              {quiz.time_limit_minutes && (
                                <span className="text-xs text-[#999] flex items-center gap-1 whitespace-nowrap">
                                  <Clock className="w-3 h-3" /> {quiz.time_limit_minutes} min
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-2 mt-2">
                              <span className="text-xs text-[#999] font-mono whitespace-nowrap">
                                {quiz.share_code}
                              </span>
                              <span className="flex-1" />
                              <button
                                onClick={() => shareQuiz(quiz)}
                                title={`Share link: /quiz/${quiz.share_code}`}
                                className={`text-xs font-semibold px-3 py-2 rounded-[var(--radius-pill)] border flex items-center gap-1.5 flex-shrink-0 transition-colors ${
                                  sharedId === quiz.id
                                    ? "border-[#cbe8d6] bg-[#e7f5ec] text-[#116b3c]"
                                    : "border-[var(--border-strong)] text-[var(--ink-soft)] hover:border-[var(--primary)]"
                                }`}
                              >
                                {sharedId === quiz.id ? (
                                  <><Check className="w-3.5 h-3.5" /> Link copied</>
                                ) : (
                                  <><Share2 className="w-3.5 h-3.5" /> Share</>
                                )}
                              </button>
                              <Link
                                href={`/quiz/${quiz.share_code}?practice=1`}
                                className="btn-primary text-xs px-4 py-2 flex-shrink-0"
                              >
                                <Play className="w-3.5 h-3.5" /> Take quiz
                              </Link>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
