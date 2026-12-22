"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  getLocalQuestions,
  saveQuizToCourse,
  removeSavedQuiz,
  syncSavedQuizzesFromServer,
  getLocalQuizzes,
  getSavedQuizzes,
  type SavedQuiz,
} from "@/lib/local";
import { ChevronDown, ChevronUp, BookOpen, Clock, Check, Trash2, Pencil, RefreshCw, Plus } from "lucide-react";
import type { Course, Question, Quiz } from "@/lib/types";
import { useConfirm, useToast } from "@/components/ui/toast";
import { readCache, writeCache } from "@/lib/admin-cache";
import { fetchListDelta, mergeList } from "@/lib/list-sync";
import { useCacheAgeLabel } from "@/lib/use-cache-age";
import { useRefreshSpin } from "@/lib/use-refresh-spin";
import { isLocalMode } from "@/lib/local";

/** Read the clock through a helper so render code stays pure. */
const nowMs = () => Date.now();

export default function AdminQuizzesPage() {
  const confirmDialog = useConfirm();
  const toast = useToast();
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [courses, setCourses] = useState<Course[]>([]);
  const [questionsMap, setQuestionsMap] = useState<Record<string, Question[]>>({});
  // The quiz ↔ course links, read once per change. Asking the store inside the
  // row render meant one read per quiz per course, which locked the page.
  const [savedLinks, setSavedLinks] = useState<SavedQuiz[]>([]);
  // A past-paper bank can run past 1,000 questions. The expanded row shows a
  // page of them and adds more on request, instead of drawing them all.
  const [questionShown, setQuestionShown] = useState(25);
  const savedCountByQuiz = useMemo(() => {
    const counts = new Map<string, number>();
    for (const link of savedLinks) {
      counts.set(link.quiz_id, (counts.get(link.quiz_id) || 0) + 1);
    }
    return counts;
  }, [savedLinks]);
  const savedPairs = useMemo(
    () => new Set(savedLinks.map((link) => `${link.quiz_id}|${link.course_id}`)),
    [savedLinks]
  );
  const [error, setError] = useState("");
  // Which row's "+" course picker is open.
  const [pickerId, setPickerId] = useState<string | null>(null);
  const refreshSpin = useRefreshSpin();

  // Loopback-only; on a deployed origin the file store is per-instance, so
  // admin reads there must use the database.
  const isLocal = isLocalMode();

  // Renders from the shared cache when it is warm, so switching admin tabs no
  // longer refetches every time. Any write is what fills it again.
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const ageLabel = useCacheAgeLabel(updatedAt);

  const fetchQuizzesAndCourses = useCallback(async (): Promise<Quiz[] | null> => {
    setError("");
    try {
      await syncSavedQuizzesFromServer();
      setSavedLinks([...getSavedQuizzes()]);

      // Only the difference: the rows this tab already holds go up as `known`,
      // so an unchanged list costs one small request instead of every quiz.
      // Typed loosely on purpose: rows are rendered generically and the page's
      // own state is untyped, so only `id` is needed for the diff.
      type DeltaRow = { id: string } & Record<string, unknown>;
      const cachedQuizzes = readCache<DeltaRow>("quizzes");
      const delta = await fetchListDelta<DeltaRow>(
        "/api/quizzes/delta",
        cachedQuizzes?.data ?? [],
        cachedQuizzes?.at ?? null,
        isLocal ? { "x-local-mode": "true" } : {}
      );
      const apiQuizzes = delta.full
        ? delta.changed
        : mergeList(cachedQuizzes?.data ?? [], delta);

      // Merge with any local-only (legacy) quizzes, dedupe by id
      const merged: Quiz[] = [...(apiQuizzes as unknown as Quiz[])];
      for (const cq of getLocalQuizzes()) {
        if (!merged.some((q) => q.id === cq.id)) {
          merged.push(cq);
        }
      }
      setQuizzes(merged);
      writeCache("quizzes", merged);
      setUpdatedAt(nowMs());

      // Fetch courses
      const resC = await fetch("/api/courses", {
        headers: isLocal ? { "x-local-mode": "true" } : {},
      });
      const dataC = await resC.json();
      const courseList: Course[] = dataC.courses || [];
      setCourses(courseList);
      writeCache("courses", courseList);
      return merged;
    } catch {
      // A failed load used to look identical to "no quizzes yet", which reads
      // as "my quizzes were deleted". Say what happened instead.
      setError("We couldn't load the quiz list. Check your connection, then press Refresh.");
      return null;
    }
  }, [isLocal]);

  useEffect(() => {
    const warmQuizzes = readCache<Quiz>("quizzes");
    const warmCourses = readCache<Course>("courses");
    queueMicrotask(() => {
      if (warmQuizzes && warmCourses) {
        setQuizzes(warmQuizzes.data);
        setCourses(warmCourses.data);
        setUpdatedAt(warmQuizzes.at);
      }
      // Paint from the cache, then revalidate anyway. Returning here made the
      // cached list authoritative for the whole tab, so a quiz deleted in the
      // meantime kept coming back on every reload.
      void fetchQuizzesAndCourses();
    });
  }, [fetchQuizzesAndCourses]);

  // Load questions for a quiz from the server file (or local fallback)
  const loadQuestions = async (quizId: string) => {
    if (questionsMap[quizId]) return;
    let qs: Question[] = [];
    try {
      const res = await fetch(`/api/quizzes/${quizId}/questions?show_answers=true`, {
        headers: isLocal ? { "x-local-mode": "true" } : {},
      });
      if (res.ok) {
        const data = await res.json();
        qs = data.questions || [];
      }
    } catch { /* ignore */ }
    if (qs.length === 0) qs = getLocalQuestions(quizId);
    setQuestionsMap((prev) => ({ ...prev, [quizId]: qs }));
  };

  const toggleExpand = (id: string) => {
    if (expandedId === id) {
      setExpandedId(null);
    } else {
      setExpandedId(id);
      setQuestionShown(25);
      loadQuestions(id);
    }
  };

  const handleSaveToCourse = async (quizId: string, courseId: string) => {
    await saveQuizToCourse(quizId, courseId);
    await syncSavedQuizzesFromServer();
    setSavedLinks([...getSavedQuizzes()]);
    setQuizzes([...quizzes]);
  };

  const handleRemoveFromCourse = async (quizId: string, courseId: string) => {
    await removeSavedQuiz(quizId, courseId);
    await syncSavedQuizzesFromServer();
    setSavedLinks([...getSavedQuizzes()]);
    setQuizzes([...quizzes]);
  };

  const handleDelete = async (quiz: Quiz) => {
    const ok = await confirmDialog({
      title: `Delete "${quiz.title}"?`,
      body: "The quiz and all its questions will be permanently deleted. This cannot be undone.",
      confirmLabel: "Delete quiz",
      tone: "danger",
    });
    if (!ok) return;
    try {
      const res = await fetch(`/api/quizzes/${quiz.id}`, {
        method: "DELETE",
        headers: isLocal ? { "x-local-mode": "true" } : {},
      });
      if (!res.ok) {
        const d = await res.json();
        toast.error(d.error || "Failed to delete quiz");
        return;
      }
      // Remove from every client-side copy: the local quiz store, the rendered
      // list, and the session cache the page paints from on reload. A stale
      // entry in any of them is a quiz that comes back from the dead.
      const remainingLocal = getLocalQuizzes().filter((q) => q.id !== quiz.id);
      localStorage.setItem("ollin_local_quizzes", JSON.stringify(remainingLocal));
      const remaining = quizzes.filter((q) => q.id !== quiz.id);
      setQuizzes(remaining);
      writeCache("quizzes", remaining);
      // Report success only once a re-read agrees the row is gone. A delete
      // that lied was the whole reason quizzes came back after a reload.
      const fresh = await fetchQuizzesAndCourses();
      if (fresh && fresh.some((q) => q.id === quiz.id)) {
        toast.error("The quiz is still on the server — it wasn't deleted. Please try again.");
        return;
      }
      toast.success(`"${quiz.title}" deleted`);
      if (expandedId === quiz.id) setExpandedId(null);
      // Remove from saved-to-course associations
      const { getSavedQuizzes } = await import("@/lib/local");
      const saved = getSavedQuizzes().filter((s) => s.quiz_id !== quiz.id);
      localStorage.setItem("ollin_local_saved_quizzes", JSON.stringify(saved));
      setSavedLinks([...saved]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete quiz");
    }
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-bold text-[#333]">Quizzes</h1>
          <p className="text-xs text-[#999] mt-0.5">{quizzes.length} quiz{quizzes.length !== 1 ? "zes" : ""} total</p>
        </div>
        <button
          onClick={() => void refreshSpin.run(() => fetchQuizzesAndCourses())}
          disabled={refreshSpin.spinning}
          title="Reload quizzes from the server"
          className="text-xs px-3 py-2 border border-[#e0e0e0] rounded hover:border-green-400 text-[#666] flex items-center gap-1.5 justify-center disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshSpin.spinning ? "animate-spin" : ""}`} /> Refresh
        </button>
        {ageLabel && <span className="text-[11px] text-[#999]">{ageLabel}</span>}
      </div>

      {error && (
        <div className="mb-4 text-xs px-3 py-2 bg-red-50 border border-red-200 text-red-600 rounded">{error}</div>
      )}

      {quizzes.length === 0 ? (
        <div className="bg-white border border-[#e0e0e0] rounded-lg p-12 text-center">
          <BookOpen className="w-8 h-8 text-[#ccc] mx-auto mb-3" />
          <p className="text-sm text-[#666]">
            {error ? "Quiz list unavailable." : "No quizzes have been created yet."}
          </p>
          <p className="text-xs text-[#999] mt-1">
            {error
              ? "Press Refresh once you're back online."
              : "Quizzes will appear here once students create them."}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {quizzes.map((quiz) => {
            const questions = questionsMap[quiz.id] || [];
            const isExpanded = expandedId === quiz.id;

            return (
              <div key={quiz.id} className="bg-white border border-[#e0e0e0] rounded-lg overflow-hidden">
                <div
                  className="flex items-center justify-between gap-2 sm:gap-3 p-3 sm:p-4 cursor-pointer hover:bg-[#f8f8f8] transition-colors"
                  onClick={() => toggleExpand(quiz.id)}
                >
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-[#333] break-words sm:truncate">{quiz.title}</p>
                    <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
                      <span className="text-xs text-[#999] font-mono whitespace-nowrap">{quiz.share_code}</span>
                      <span className="text-xs text-[#999] flex items-center gap-1 whitespace-nowrap">
                        <BookOpen className="w-3 h-3" />{" "}
                        {questions.length > 0 ? `${questions.length} questions` : "…"}
                      </span>
                      {quiz.time_limit_minutes && (
                        <span className="text-xs text-[#999] flex items-center gap-1 whitespace-nowrap">
                          <Clock className="w-3 h-3" /> {quiz.time_limit_minutes}m
                        </span>
                      )}
                      {/* Whether students can find it under Test quizzes. */}
                      {(() => {
                        const inTest = savedCountByQuiz.get(quiz.id) || 0;
                        return (
                          <span
                            className={
                              inTest > 0
                                ? "text-[11px] px-2 py-0.5 rounded-full bg-green-50 text-green-700 border border-green-200 whitespace-nowrap"
                                : "text-[11px] px-2 py-0.5 rounded-full bg-[#f4f4f4] text-[#888] border border-[#e5e5e5] whitespace-nowrap"
                            }
                          >
                            {inTest > 0 ? `In Test quizzes (${inTest})` : "Not in Test quizzes"}
                          </span>
                        );
                      })()}
                    </div>
                  </div>
                  <div className="flex items-center gap-0.5 sm:gap-2 flex-shrink-0">
                    <span className={`badge whitespace-nowrap ${quiz.status === "published" ? "badge-success" : quiz.status === "draft" ? "badge-warning" : "badge-slate"}`}>
                      {quiz.status}
                    </span>
                    <span className="text-xs text-[#999] hidden sm:inline">
                      {new Date(quiz.created_at).toLocaleDateString()}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setPickerId(pickerId === quiz.id ? null : quiz.id);
                      }}
                      className="p-2 min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded hover:bg-green-50 text-[#999] hover:text-green-600 transition-colors"
                      title="Add to Test quizzes"
                      aria-label={`Add ${quiz.title} to Test quizzes`}
                      aria-expanded={pickerId === quiz.id}
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                    <a
                      href={`/dashboard/create?edit=${quiz.id}`}
                      onClick={(e) => e.stopPropagation()}
                      className="p-2 min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded hover:bg-green-50 text-[#999] hover:text-green-600 transition-colors"
                      title="Edit quiz"
                      aria-label={`Edit ${quiz.title}`}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </a>
                    <button
                      onClick={(e) => { e.stopPropagation(); handleDelete(quiz); }}
                      className="p-2 min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded hover:bg-red-50 text-[#999] hover:text-red-500 transition-colors"
                      title="Delete quiz"
                      aria-label={`Delete ${quiz.title}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                    {isExpanded ? (
                      <ChevronUp className="w-4 h-4 text-[#999]" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-[#999]" />
                    )}
                  </div>
                </div>

                {/* "+" course picker — the only way in, so it also needs an
                    empty state rather than silently doing nothing. */}
                {pickerId === quiz.id && (
                  <div className="border-t border-[#e0e0e0] bg-[#f8f8f8] px-4 py-3">
                    {courses.length === 0 && (
                      <p className="text-[10px] text-[#999] mb-2">
                        No courses yet — add one under Courses, then come back here.
                      </p>
                    )}
                    <div className="flex flex-wrap gap-2">
                      {courses.map((course) => {
                        const saved = savedPairs.has(`${quiz.id}|${course.id}`);
                        return saved ? (
                          <button
                            key={course.id}
                            onClick={() => handleRemoveFromCourse(quiz.id, course.id)}
                            className="px-2.5 py-1 text-[10px] font-medium rounded bg-green-50 text-green-700 border border-green-200 hover:bg-red-50 hover:text-red-600 hover:border-red-200 transition-colors flex items-center gap-1"
                            title={`Remove from ${course.code}`}
                          >
                            <Check className="w-3 h-3" /> {course.code}
                          </button>
                        ) : (
                          <button
                            key={course.id}
                            onClick={() => handleSaveToCourse(quiz.id, course.id)}
                            className="px-2.5 py-1 text-[10px] font-medium rounded bg-white text-[#666] border border-[#e0e0e0] hover:border-green-400 hover:text-green-600 transition-colors flex items-center gap-1"
                            title={`Add to ${course.code}`}
                          >
                            <Plus className="w-3 h-3" /> {course.code}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Expanded: questions */}
                {isExpanded && (
                  <div className="border-t border-[#e0e0e0] bg-[#f8f8f8] p-4">
                    {/* Questions */}
                    {questions.length > 0 ? (
                      <>
                        <p className="text-xs font-semibold text-[#666] mb-3">Questions</p>
                        <div className="space-y-2">
                          {questions.slice(0, questionShown).map((q, idx: number) => (
                            <div key={q.id} className="bg-white border border-[#e0e0e0] rounded p-3">
                              <div className="flex items-start gap-2">
                                <span className="w-5 h-5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold flex items-center justify-center flex-shrink-0 mt-0.5">
                                  {idx + 1}
                                </span>
                                <div className="flex-1 min-w-0">
                                  <p className="text-xs font-medium text-[#333]">{q.question_text}</p>
                                  {q.options && Array.isArray(q.options) && (
                                    <div className="mt-1.5 space-y-0.5">
                                      {q.options.map((opt: string, oi: number) => {
                                        const isCorrect =
                                          q.question_type === "true_false"
                                            ? String(q.correct_answer).toLowerCase() ===
                                              String(opt).toLowerCase()
                                            : String(oi) === String(q.correct_answer);
                                        return (
                                          <p key={oi} className={`text-[11px] ${isCorrect ? "text-green-600 font-medium" : "text-[#666]"}`}>
                                            {String.fromCharCode(65 + oi)}. {opt}
                                            {isCorrect && " ✓"}
                                          </p>
                                        );
                                      })}
                                    </div>
                                  )}
                                  {(q.question_type === "short_answer" || q.question_type === "fill_blank") && q.correct_answer && (
                                    <p className="text-[11px] text-green-600 font-medium mt-1">
                                      Answer: {q.correct_answer}
                                    </p>
                                  )}
                                  {q.explanation && (
                                    <p className="text-[10px] text-[#999] mt-1.5 bg-[#f0f0f0] rounded px-2 py-1">
                                      {q.explanation}
                                    </p>
                                  )}
                                </div>
                              </div>
                            </div>
                          ))}
                          {questions.length > questionShown && (
                            <button
                              type="button"
                              onClick={() => setQuestionShown((n) => n + 100)}
                              className="w-full text-xs px-3 py-2 rounded border border-[#e0e0e0] bg-white text-[#666] hover:border-green-400"
                            >
                              Show more questions ({questionShown} of {questions.length})
                            </button>
                          )}
                        </div>
                      </>
                    ) : (
                      <p className="text-xs text-[#999] text-center">No questions found for this quiz.</p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
