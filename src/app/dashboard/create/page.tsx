"use client";

import { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { generateQuizCode } from "@/lib/utils";
import { readApiResult, statusMessage, toUserMessage } from "@/lib/client-errors";
import { isLocalMode, addLocalQuiz, getLocalUser } from "@/lib/local";
import { cleanText } from "@/lib/utils";
import { prepareUpload } from "@/lib/client-extract";
import { invalidateResource } from "@/lib/prefetch";
import { Quiz, Course } from "@/lib/types";
import { FigureEditor } from "@/components/FigureEditor";
import { QuestionFigure } from "@/components/QuestionFigure";
import {
  Upload,
  FileText,
  Loader2,
  CheckCircle,
  AlertCircle,
  Copy,
  Check,
  Pencil,
  Trash2,
  WifiOff,
} from "lucide-react";
import { useOffline } from "@/lib/use-offline";
import { usePendingAction } from "@/lib/use-pending-action";

interface GeneratedQ {
  type: string;
  question: string;
  options?: string[];
  correctAnswer: string;
  explanation: string;
  topic?: string;
  difficulty?: string;
  /** Chart data the question refers to, drawn as SVG on the quiz page. */
  figure?: import("@/lib/question-figure").QuestionFigure | null;
  /** Passage/case printed above the question. */
  preamble?: string | null;
}

/** A question row as returned by the quiz-edit endpoint. */
interface EditQuestionPayload {
  id?: string;
  type?: string;
  question_type?: string;
  question?: string;
  question_text?: string;
  options?: string[] | null;
  correct_answer?: string;
  explanation?: string | null;
  topic?: string | null;
  difficulty?: string;
  figure?: GeneratedQ["figure"];
  preamble?: string | null;
}

/** Read the clock through a helper so render code stays pure. */
const nowMs = () => Date.now();

/** Placeholder titles produced when the model gives no title of its own. */
const GENERIC_TITLES = new Set(["material analysis", "untitled quiz", "quiz"]);

// The host caps each request at 4.5 MB, so big files are read in the browser:
// PDF, DOCX and TXT become plain text, and photos and scanned PDFs become one
// small JPEG. This cap only stops files that are too big to open in the browser.
const MAX_UPLOAD_MB = 25;
const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;

/** A stable draft id: reused by retries, replaced after a successful save. */
function freshDraftId(): string {
  return typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `draft-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export default function CreateQuizPage() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const offline = useOffline();

  // Course
  const [courses, setCourses] = useState<Course[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState("");

  // Material
  const [materialText, setMaterialText] = useState("");
  const [materialTitle, setMaterialTitle] = useState("");

  // Names the analyzer invents when the model supplies none. Prefilling the
  // title field with one is how a quiz gets saved under a name nobody chose,
  // so they are treated as "no title" everywhere.
  const [materialFile, setMaterialFile] = useState<File | null>(null);
  const [materialType, setMaterialType] = useState<"paste" | "file">("file");
  const [sourceMode, setSourceMode] = useState<"material" | "exam">("material");
  const [materialFileBase64, setMaterialFileBase64] = useState("");
  const [materialFileType, setMaterialFileType] = useState("");
  const [extracting, setExtracting] = useState(false);
  const [extractWarning, setExtractWarning] = useState("");

  const resolvedTitle = () => {
    const typed = quizTitle.trim();
    if (typed && !GENERIC_TITLES.has(typed.toLowerCase())) return typed;
    return materialTitle || fallbackQuizTitle();
  };

  // Named fallback so no quiz is ever saved as the generic "Untitled Quiz" —
  // derived from the first question's text (or the material/exam context).
  const fallbackQuizTitle = () => {
    const firstQ = questions.find((q) => q.question?.trim());
    if (firstQ) {
      const t = firstQ.question.trim().slice(0, 60);
      return t.length < firstQ.question.trim().length ? `${t}…` : t;
    }
    return sourceMode === "exam" ? "Extracted exam" : "Practice quiz";
  };

  // Quiz config
  const [quizTitle, setQuizTitle] = useState("");
  const [quizMode, setQuizMode] = useState<"self" | "host" | "both">("host");

  const [questionCount, setQuestionCount] = useState(10);
  const [questionTypes, setQuestionTypes] = useState<string[]>(["multiple_choice"]);
  const [customInstructions, setCustomInstructions] = useState("");
  const [timeLimit, setTimeLimit] = useState<number | "">("");
  const [shuffleQuestions, setShuffleQuestions] = useState(true);
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");

  // Questions
  const [questions, setQuestions] = useState<GeneratedQ[]>([]);
  // Generation costs a model call and publish writes rows: each must run once
  // per click. The lock is synchronous, so a double tap cannot get through.
  const { pending: generating, begin: beginGenerate, end: endGenerate } = usePendingAction();
  // Seconds spent generating. A spinner alone reads as "frozen" on a ten-second
  // wait; a counter proves the request is alive.
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  useEffect(() => {
    if (!generating) {
      queueMicrotask(() => setElapsedSeconds(0));
      return;
    }
    const started = Date.now();
    const id = setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - started) / 1000));
    }, 500);
    return () => clearInterval(id);
  }, [generating]);
  const [generateError, setGenerateError] = useState("");
  const [generateNotice, setGenerateNotice] = useState("");
  // Shown while the site draws pictures for questions that need one.
  const [imageStatus, setImageStatus] = useState("");
  const [editingIdx, setEditingIdx] = useState<number | null>(null);

  // Publishing
  const { pending: publishing, begin: beginPublish, end: endPublish } = usePendingAction();
  // One id for the whole draft. Saving the same form twice (a retry after a
  // failed-looking request) updates this quiz instead of creating a second
  // copy of it under the same title. It is replaced once a save succeeds, so
  // the next quiz built in this session is a new row rather than an overwrite.
  const [draftId, setDraftId] = useState(freshDraftId);
  const [generatedCode, setGeneratedCode] = useState("");
  const [copiedLink, setCopiedLink] = useState(false);

  // Edit mode (?edit=<quizId>) — load an existing quiz and save in place
  const [editId, setEditId] = useState<string | null>(null);
  const [editShareCode, setEditShareCode] = useState("");
  const [editCreatedAt, setEditCreatedAt] = useState<string>("");
  const [editLoading, setEditLoading] = useState(false);
  const [editError, setEditError] = useState("");
  // Editing opens on the questions that already exist; the upload/AI panel is
  // opt-in, otherwise the page looks like a brand-new quiz.
  const [builderOpen, setBuilderOpen] = useState(false);

  // Edit mode: load the quiz (with answers — server checks host/admin) and
  // prefill every field so saving writes back to the same quiz.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const id = params.get("edit");
    if (!id) return;
    queueMicrotask(() => {
      setEditId(id);
      setEditLoading(true);
    });
    (async () => {
      try {
        const headers: Record<string, string> = {};
        if (isLocalMode()) headers["x-local-mode"] = "true";
        const res = await fetch(`/api/quizzes/${encodeURIComponent(id)}?include=answers`, { headers });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || statusMessage(res.status));
        const qz = data.quiz;
        const qs = (data.questions || []) as EditQuestionPayload[];
        setEditShareCode(qz.share_code || "");
        setEditCreatedAt(qz.created_at || "");
        setQuizTitle(qz.title || "");
        setTimeLimit(qz.time_limit_minutes || "");
        setShuffleQuestions(qz.shuffle_questions ?? true);
        setStartsAt(qz.starts_at ? new Date(qz.starts_at).toISOString().slice(0, 16) : "");
        setEndsAt(qz.ends_at ? new Date(qz.ends_at).toISOString().slice(0, 16) : "");
        setSelectedCourseId(qz.course_id || "");
        setQuestions(
          qs.map((q) => {
            const type = q.question_type || q.type || "multiple_choice";
            const options: string[] | undefined = q.options || undefined;
            // Older/AI-made questions may store the correct OPTION TEXT instead
            // of its index — map it back so the editor highlights the answer
            // and re-saving stores the form the grader expects.
            let correctAnswer = String(q.correct_answer ?? "");
            if (type === "multiple_choice" && options?.length && !/^\d+$/.test(correctAnswer)) {
              const idx = options.findIndex(
                (opt) => String(opt).trim().toLowerCase() === correctAnswer.trim().toLowerCase()
              );
              if (idx >= 0) correctAnswer = String(idx);
            } else if (type === "true_false") {
              correctAnswer = correctAnswer.toLowerCase().startsWith("t") ? "true" : "false";
            }
            return {
              type,
              question: q.question_text || q.question || "",
              options,
              correctAnswer,
              explanation: q.explanation || "",
              topic: q.topic || "",
              difficulty: q.difficulty || "medium",
              figure: q.figure ?? null,
              preamble: q.preamble ?? null,
            };
          })
        );
      } catch (e) {
        setEditError(e instanceof Error ? e.message : "Could not load this quiz for editing.");
      } finally {
        setEditLoading(false);
      }
    })();
  }, []);

  // Fetch courses (filtered by student's program)
  useEffect(() => {
    const fetchCourses = async () => {
      try {
        const isLocal = isLocalMode();
        let programId: string | undefined;

        if (isLocal) {
          getLocalUser();
          // In local, user has no program assigned — show all courses
          programId = undefined;
        } else {
          const { createClient } = await import("@/lib/supabase/client");
          const supabase = createClient();
          if (supabase) {
            const { data: userData } = await supabase.auth.getUser();
            if (userData.user) {
              const { data: profile } = await supabase
                .from("profiles")
                .select("program_id")
                .eq("id", userData.user.id)
                .single();
              programId = profile?.program_id || undefined;
            }
          }
        }

        const params = new URLSearchParams();
        if (programId) params.set("program_id", programId);

        const res = await fetch(`/api/courses?${params.toString()}`, {
          headers: isLocal ? { "x-local-mode": "true" } : {},
        });
        const data = await res.json();
        let fetchedCourses: Course[] = data.courses || [];

        // In local mode, filter courses by student's current year
        if (isLocal) {
          const localUser = getLocalUser();
          const studentYear = localUser?.current_year;
          if (studentYear) {
            fetchedCourses = fetchedCourses.filter((c) => !c.year || c.year === studentYear);
          }
        }

        setCourses(fetchedCourses);
      } catch { /* ignore */ }
    };
    fetchCourses();
  }, []);

  // File upload → prepared in the browser (text for documents, a small JPEG
  // for photos and scans), so the request body stays small.
  const handleFileUpload = async (file: File) => {
    if (file.size > MAX_UPLOAD_BYTES) {
      setMaterialFile(null);
      setMaterialFileBase64("");
      setMaterialFileType("");
      setMaterialText("");
      setExtractWarning(
        `This file is ${(file.size / 1024 / 1024).toFixed(1)} MB. The largest file you can upload is ${MAX_UPLOAD_MB} MB.`
      );
      return;
    }

    setMaterialFile(file);
    setMaterialTitle(file.name.replace(/\.[^/.]+$/, ""));
    setExtractWarning("");
    setMaterialFileBase64("");
    setMaterialFileType("");
    setMaterialText("");
    setExtracting(true);
    try {
      const prepared = await prepareUpload(file);
      if (prepared.kind === "text") {
        setMaterialText(prepared.text);
      } else {
        setMaterialFileBase64(prepared.base64);
        setMaterialFileType(prepared.type);
        // Placeholder so the generate button is enabled when the file has no
        // readable text yet (an image or scan); the server handles the file.
        setMaterialText(`[FILE:${file.name}]`);
      }
      if (prepared.note) setExtractWarning(prepared.note);
    } catch (err) {
      setMaterialFile(null);
      setExtractWarning(err instanceof Error ? err.message : "Failed to read file");
    } finally {
      setExtracting(false);
    }
  };

  // Generate questions
  const handleGenerate = async () => {
    if (!materialText.trim()) return;
    if (!beginGenerate()) return;
    setGenerateError("");
    setGenerateNotice("");

    try {
      const body: Record<string, unknown> = {
        question_count: questionCount,
        question_types: questionTypes.length > 0 ? questionTypes : ["multiple_choice"],
        mode: sourceMode === "exam" ? "exam" : "generate",
      };

      if (customInstructions.trim()) {
        body.custom_instructions = customInstructions.trim();
      }

      // The chosen course lets the server attach that course's question-setting
      // guide, so the questions match how the course's lecturers set them.
      if (selectedCourseId) {
        const course = courses.find((c) => c.id === selectedCourseId);
        body.course_id = selectedCourseId;
        if (course) {
          body.course_name = course.name;
          if (course.code) body.course_code = course.code;
        }
      }

      if (materialFileBase64 && materialFileType) {
        body.file_data = materialFileBase64;
        body.file_type = materialFileType;
        body.file_name = materialFile?.name || "document";
      } else {
        body.material_text = materialText;
      }

      // The server streams heartbeats while it works and ends with the real
      // status, so the timer covers the whole exchange rather than just the
      // headers. It is a backstop for a connection that goes silent altogether;
      // the server finishes well before it.
      const payload = JSON.stringify(body);
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 75_000);
      let data: {
        questions?: GeneratedQ[];
        requested?: number;
        generated?: number;
        analysis?: { title?: string };
      };
      try {
        const res = await fetch("/api/generate-questions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: payload,
          signal: controller.signal,
        });
        const result = await readApiResult<{
          questions?: GeneratedQ[];
          requested?: number;
          generated?: number;
          analysis?: { title?: string };
          error?: string;
        }>(res);
        if (result.status >= 400) {
          const serverError =
            typeof result.body.error === "string" ? result.body.error : "";
          if (!serverError && result.status === 413 && payload.length < 4_000_000) {
            // The host only sends 413 for a body over its limit. This body is
            // well under that, so the link broke or a proxy refused the slow
            // upload — do not blame the file size.
            throw new Error(
              "The connection broke while sending the file. Check your connection and try again."
            );
          }
          throw new Error(serverError || statusMessage(result.status));
        }
        data = result.body;
      } catch (fetchErr) {
        if (fetchErr instanceof DOMException && fetchErr.name === "AbortError") {
          // Keep it about what the user can do; hosting limits are our problem,
          // not theirs to reason about. Diagnostics stay in the console.
          console.warn("[generate] request aborted after 75s without finishing");
          throw new Error("That took too long and was stopped. Please try again — a shorter piece of material is quicker.");
        }
        throw fetchErr;
      } finally {
        clearTimeout(timeout);
      }

      setQuestions(data.questions ?? []);
      if (
        typeof data.requested === "number" &&
        typeof data.generated === "number" &&
        data.generated < data.requested
      ) {
        setGenerateNotice(
          `Your material supported ${data.generated} of the ${data.requested} questions you asked for. Add more material, or ask for fewer questions.`
        );
      }
      const suggested = (data.analysis?.title || "").trim();
      if (!quizTitle && suggested && !GENERIC_TITLES.has(suggested.toLowerCase())) {
        setQuizTitle(suggested);
      }

      // Draw the pictures the questions asked for. Up to three per quiz; a
      // failed one stays as a description with a "Make picture" button in its
      // editor, so the question can still be fixed or published without it.
      const list = data.questions ?? [];
      const needPicture = list
        .map((q, idx) => ({ q, idx }))
        .filter(({ q }) =>
          q.figure?.kind === "image" && !q.figure.src && (q.figure.prompt ?? "").trim().length >= 8
        )
        .slice(0, 3);
      let pictureFailures = 0;
      for (let n = 0; n < needPicture.length; n++) {
        const { q, idx } = needPicture[n];
        const fig = q.figure!;
        setImageStatus(`Drawing picture ${n + 1} of ${needPicture.length}…`);
        try {
          const res = await fetch("/api/generate-image", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              prompt: fig.prompt,
              question: q.question,
              title: fig.title || "",
              caption: fig.caption || "",
            }),
            signal: AbortSignal.timeout(60_000),
          });
          const result = await readApiResult<{ figure?: GeneratedQ["figure"]; error?: string }>(res);
          if (result.status < 400 && result.body.figure) {
            const drawn = result.body.figure;
            setQuestions((prev) =>
              prev.map((qq, i) =>
                i === idx && qq.figure?.kind === "image" && qq.figure.prompt === fig.prompt && !qq.figure.src
                  ? { ...qq, figure: drawn }
                  : qq
              )
            );
          } else {
            pictureFailures++;
            console.warn("[generate-image] failed:", result.body.error || result.status);
          }
        } catch (err) {
          pictureFailures++;
          console.warn("[generate-image] failed:", err instanceof Error ? err.message : err);
        }
      }
      setImageStatus("");
      if (pictureFailures > 0) {
        setGenerateNotice((prev) =>
          [
            prev,
            `${pictureFailures} picture${pictureFailures === 1 ? "" : "s"} could not be drawn. Open the question and select “Make picture” to try again.`,
          ]
            .filter(Boolean)
            .join(" ")
        );
      }
    } catch (err) {
      setGenerateError(toUserMessage(err, "We couldn't generate questions. Please try again."));
    } finally {
      endGenerate();
    }
  };

  // Publish
  const handlePublish = async () => {
    // A theory question is marked against its model answer. Publishing one
    // without a usable model answer would leave the AI nothing to mark it
    // against, so the save is refused here before the request is made.
    const theoryDefect = questions.findIndex(
      (q) => q.type === "theory" && String(q.correctAnswer || "").trim().length < 20
    );
    if (theoryDefect >= 0) {
      setGenerateError(
        `Question ${theoryDefect + 1} is a theory question, so it needs a model answer of at least a sentence — that model answer is the marking scheme every student's answer is judged against.`
      );
      setEditingIdx(theoryDefect);
      return;
    }
    // A question that refers to a picture must not reach students without it.
    const pictureDefect = questions.findIndex(
      (q) => q.figure?.kind === "image" && !q.figure.src
    );
    if (pictureDefect >= 0) {
      setGenerateError(
        `Question ${pictureDefect + 1} needs a picture that has not been made yet. Open it and select “Make picture”, or remove the picture before publishing.`
      );
      setEditingIdx(pictureDefect);
      return;
    }
    if (!beginPublish()) return;
    try {
      let shareCode = editId
        ? editShareCode
        : quizMode === "self"
        ? `SELF-${nowMs()}`
        : generateQuizCode();
      // Attribute the quiz to the actually logged-in user (not a hard-coded id)
      let currentUserId = "";
      try {
        const raw = localStorage.getItem("ollin_local_user");
        if (raw) currentUserId = JSON.parse(raw).id || currentUserId;
      } catch { /* keep empty */ }

      if (isLocalMode()) {
        const localQuiz: Quiz = {
          id: editId || `local-quiz-${draftId}`,
          host_id: currentUserId,
          title: resolvedTitle(),
          description: null,
          share_code: shareCode || `SELF-${nowMs()}`,
          time_limit_minutes: timeLimit || null,
          max_attempts: 1,
          show_answers_after: "after_completion",
          shuffle_questions: shuffleQuestions,
          shuffle_options: true,
          passing_score: 60,
          starts_at: startsAt ? new Date(startsAt).toISOString() : null,
          ends_at: endsAt ? new Date(endsAt).toISOString() : null,
          status: "published",
          course_id: selectedCourseId || null,
          material_id: null,
          created_at: editCreatedAt || new Date().toISOString(),
          updated_at: new Date().toISOString(),
        } as Quiz;
        // Convert GeneratedQ[] to Question[] for storage
        const localQuestions = questions.map((q, idx) => ({
          id: `local-q-${Date.now()}-${idx}`,
          quiz_id: localQuiz.id,
          question_text: q.question,
          question_type: q.type as "multiple_choice" | "true_false" | "short_answer" | "fill_blank" | "theory",
          options: q.options || null,
          correct_answer: q.correctAnswer,
          explanation: q.explanation,
          topic: q.topic || null,
          difficulty: (q.difficulty || "medium") as "easy" | "medium" | "hard",
          marks: 1,
          order_index: idx,
          created_at: new Date().toISOString(),
          figure: q.figure ?? null,
          preamble: q.preamble ?? null,
        }));
        // Persist server-side (visible from any browser + admin panel) AND locally
        try {
          const saveRes = await fetch(editId ? `/api/quizzes/${encodeURIComponent(editId)}` : "/api/quizzes", {
            method: editId ? "PUT" : "POST",
            headers: { "Content-Type": "application/json", "x-local-mode": "true" },
            body: JSON.stringify({
              title: localQuiz.title,
              quiz: localQuiz,
              questions: localQuestions,
            }),
          });
          if (!saveRes.ok) {
            const err = await saveRes.json();
            throw new Error(err.error || "Failed to save quiz");
          }
          // The server owns the share code that was actually stored; showing
          // a locally invented one handed out a code that found no quiz.
          const saved = await saveRes.json().catch(() => ({}));
          if (saved?.code) shareCode = saved.code;
        } catch (saveErr) {
          setGenerateError(saveErr instanceof Error ? saveErr.message : "Failed to save quiz. Please try again.");
          endPublish();
          return;
        }
        addLocalQuiz(localQuiz, localQuestions);
        // Drop the warmed quiz list: it was cached when the app loaded, so a
        // quiz published now stayed invisible on My Quizzes until a hard
        // reload — which looks exactly like "the quiz didn't save".
        invalidateResource("quizzes");
        invalidateResource("my-quizzes");
        invalidateResource("dashboard");
        // Notify quiz creator
        const { addNotification } = await import("@/lib/local");
        addNotification(
          "Quiz published",
          `Your quiz "${localQuiz.title}" is now live and ready for participants.`,
          "quiz"
        );
        setGeneratedCode(shareCode);
        setDraftId(freshDraftId());
        return;
      }

      // Deployed: save through the app API with the app's own session.
      //
      // This used to insert straight into Supabase from the browser after
      // checking Supabase auth, which signed-in users do not have — so saving
      // bounced them to /login, and an edit inserted a duplicate quiz instead
      // of updating the existing one.
      const quizPayload = {
        id: editId || draftId,
        title: resolvedTitle(),
        description: null,
        share_code: shareCode,
        time_limit_minutes: timeLimit || null,
        show_answers_after: "after_completion",
        shuffle_questions: shuffleQuestions,
        shuffle_options: true,
        passing_score: 60,
        course_id: selectedCourseId || null,
        starts_at: startsAt ? new Date(startsAt).toISOString() : null,
        ends_at: endsAt ? new Date(endsAt).toISOString() : null,
        status: "published",
        created_at: editCreatedAt || undefined,
      };

      const res = await fetch(
        editId ? `/api/quizzes/${encodeURIComponent(editId)}` : "/api/quizzes",
        {
          method: editId ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: resolvedTitle(),
            quiz: quizPayload,
            questions: questions.map((q, idx) => ({
              question_text: q.question,
              question_type: q.type,
              options: q.options || null,
              correct_answer: q.correctAnswer,
              explanation: q.explanation,
              topic: q.topic || null,
              difficulty: q.difficulty || "medium",
              marks: 1,
              order_index: idx,
              figure: q.figure ?? null,
              preamble: q.preamble ?? null,
            })),
          }),
        }
      );
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        if (res.status === 401) { router.push("/login"); return; }
        throw new Error(err.error || "Failed to save quiz");
      }

      const saved = await res.json().catch(() => ({}));
      if (saved?.code) shareCode = saved.code;

      invalidateResource("quizzes");
      invalidateResource("my-quizzes");
      setDraftId(freshDraftId());
      setGeneratedCode(shareCode);
    } catch (err) {
      setGenerateError(err instanceof Error ? err.message : "Failed to publish quiz");
    } finally {
      endPublish();
    }
  };

  const updateQuestion = (
    idx: number,
    field: keyof GeneratedQ,
    value: string | string[] | GeneratedQ["figure"] | GeneratedQ["preamble"]
  ) => {
    setQuestions((prev) => prev.map((q, i) => (i === idx ? { ...q, [field]: value } : q)));
  };

  /** A case study spans several questions: paste the context once, reuse it. */
  const applyPreamble = (idx: number, everywhere: boolean) => {
    const text = questions[idx]?.preamble?.trim();
    if (!text) return;
    setQuestions((prev) =>
      prev.map((q, i) =>
        everywhere || (i > idx && i <= idx + 3) ? { ...q, preamble: text } : q
      )
    );
  };

  const deleteQuestion = (idx: number) => {
    setQuestions((prev) => prev.filter((_, i) => i !== idx));
  };

  const addManualQuestion = () => {
    setQuestions((prev) => [
      ...prev,
      {
        type: "multiple_choice",
        question: "",
        options: ["", "", "", ""],
        correctAnswer: "0",
        explanation: "",
        topic: "",
        difficulty: "medium",
      },
    ]);
    setEditingIdx(questions.length);
  };

  const updateQuestionOptions = (idx: number, optIdx: number, value: string) => {
    setQuestions((prev) => {
      const updated = [...prev];
      const opts = [...(updated[idx].options || [])];
      opts[optIdx] = value;
      updated[idx] = { ...updated[idx], options: opts };
      return updated;
    });
  };

  const setCorrectAnswer = (idx: number, optIdx: number) => {
    setQuestions((prev) => {
      const updated = [...prev];
      updated[idx] = { ...updated[idx], correctAnswer: String(optIdx) };
      return updated;
    });
  };

  const copyShareLink = () => {
    navigator.clipboard.writeText(`${window.location.origin}/quiz/${generatedCode}`);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  // A quiz made for yourself is ready to take the moment it is saved. Sending
  // the creator to a "ready" screen and making them find it in My Quizzes
  // first was an extra step for a quiz only they can take.
  useEffect(() => {
    if (!generatedCode || editId || !generatedCode.startsWith("SELF-")) return;
    router.push(`/quiz/${generatedCode}?guest=Me`);
  }, [generatedCode, editId, router]);

  // ── Published screen ──────────────────────
  if (generatedCode) {
    const isSelfStudy = generatedCode.startsWith("SELF-");
    return (
      <div className="text-center py-8">
        <div className="w-16 h-16 bg-[var(--primary-soft)] text-[var(--primary)] rounded-full flex items-center justify-center mx-auto mb-4">
          <CheckCircle className="w-8 h-8" />
        </div>
        <h1 className="greeting">
          {editId ? "Changes saved" : isSelfStudy ? "Quiz ready" : "Quiz published"}
        </h1>
        <p className="greeting-sub mb-6">
          {editId
            ? "Your quiz is updated. Its code and existing attempts are unchanged."
            : isSelfStudy
              ? "Your quiz is ready. Start whenever you want."
              : "Share this code with your classmates."}
        </p>

        {!isSelfStudy && (
          <div className="app-card mb-6">
            <p className="text-xs font-semibold text-[var(--ink-faint)] uppercase tracking-wider mb-2">Share code</p>
            <div className="text-4xl font-bold font-mono tracking-widest text-[var(--primary)] mb-4">
              {generatedCode}
            </div>
            <button onClick={copyShareLink} className="btn-primary w-full py-2.5 text-xs">
              {copiedLink ? (
                <><Check className="w-4 h-4" /> Copied!</>
              ) : (
                <><Copy className="w-4 h-4" /> Copy Quiz Link</>
              )}
            </button>
          </div>
        )}

        <div className="flex gap-3 justify-center">
          <Link href="/dashboard" className="btn-primary text-xs">Dashboard</Link>
          {(isSelfStudy || quizMode === "both") && (
            <Link
              href={`/quiz/${generatedCode}?guest=Me`}
              className="btn-primary text-xs"
            >
              Start quiz
            </Link>
          )}
          {quizMode === "host" && (
            <Link
              href={`/quiz/${generatedCode}?guest=Me`}
              className="btn-primary text-xs"
            >
              Preview
            </Link>
          )}
        </div>
      </div>
    );
  }

  // ── Main form ──────────────────────
  return (
    <div className="pt-2">
      <div className="mb-5">
        <h1 className="greeting">{editId ? "Edit quiz" : "Create quiz"}</h1>
        <p className="greeting-sub">
          {editId
            ? `Change anything below, then save — the quiz keeps its code${editShareCode ? ` (${editShareCode})` : ""} and attempts.`
            : "Upload material, configure, and publish."}
        </p>
      </div>

      {offline && (
        <div
          role="status"
          className="mb-4 p-3 bg-[#fdf4e3] border border-[#f0d9a8] text-[#7a4b00] text-xs rounded flex items-center gap-2"
        >
          <WifiOff className="w-4 h-4 flex-shrink-0" />
          You&apos;re offline. Generating questions needs a connection — you can still set up the rest.
        </div>
      )}

      {editLoading && questions.length === 0 && (
        <p className="text-xs text-[var(--ink-faint)] mb-3" aria-live="polite">
          Loading this quiz…
        </p>
      )}

      {editError && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-600 text-xs rounded flex items-center gap-2">
          <AlertCircle className="w-4 h-4 flex-shrink-0" /> {editError}
        </div>
      )}

      <div className="space-y-4">
        {/* Course */}
        <div className="app-card">
          <label className="block text-sm font-bold mb-2 text-[var(--ink)]">Course</label>
          <select
            value={selectedCourseId}
            onChange={(e) => setSelectedCourseId(e.target.value)}
            className="input-field"
          >
            <option value="">Select a course...</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>{c.code} — {c.name}</option>
            ))}
          </select>
          {courses.length === 0 && (
            <p className="text-xs text-[#999] mt-1">No courses available. Ask admin to add courses.</p>
          )}
        </div>

        {/* Builder tools — hidden while editing until asked for, so the page
            opens on the saved quiz rather than an empty uploader. */}
        {(!editId || builderOpen) && (
        <>
        {/* Material */}
        <div className="app-card">
          <label className="block text-sm font-bold mb-3 text-[var(--ink)]">Study material</label>

          {/* Source mode: build questions from material, or extract from an existing exam */}
          <div className="flex gap-2 p-1 bg-slate-100 rounded-lg mb-4 max-w-md">
            <button
              type="button"
              onClick={() => setSourceMode("material")}
              className={`flex-1 py-1.5 px-3 rounded text-xs font-medium transition-colors ${
                sourceMode === "material" ? "bg-white text-green-600 shadow-sm" : "text-slate-500 hover:text-slate-800"
              }`}
            >
              Build questions from material
            </button>
            <button
              type="button"
              onClick={() => setSourceMode("exam")}
              className={`flex-1 py-1.5 px-3 rounded text-xs font-medium transition-colors ${
                sourceMode === "exam" ? "bg-white text-green-600 shadow-sm" : "text-slate-500 hover:text-slate-800"
              }`}
            >
              I have an exam paper
            </button>
          </div>
          {sourceMode === "exam" && (
            <p className="text-xs text-[#666] -mt-2 mb-3">
              Upload or paste an existing exam or test. The questions are taken exactly as written, with the correct answers filled in — nothing is generated.
            </p>
          )}

          <div className="flex gap-2 p-1 bg-slate-100 rounded-lg mb-4 max-w-xs">
            <button
              onClick={() => setMaterialType("file")}
              className={`flex-1 py-1.5 px-3 rounded text-xs font-medium transition-colors ${materialType === "file" ? "bg-white text-green-600 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}
            >
              Upload file
            </button>
            <button
              onClick={() => setMaterialType("paste")}
              className={`flex-1 py-1.5 px-3 rounded text-xs font-medium transition-colors ${materialType === "paste" ? "bg-white text-green-600 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}
            >
              Paste text
            </button>
          </div>

          {materialType === "paste" ? (
            <div>
              <textarea
                value={materialText}
                onChange={(e) => setMaterialText(e.target.value)}
                placeholder={sourceMode === "exam" ? "Paste the exam paper here (questions with or without answers)..." : "Paste lecture notes, textbook chapters, or study guides here..."}
                rows={8}
                className="input-field text-sm resize-y"
              />
              {materialText && (
                <div className="flex justify-between items-center text-xs text-[#999] mt-1.5">
                  <span>{materialText.length.toLocaleString()} characters</span>
                  <span>{materialText.split(/\s+/).filter(Boolean).length} words</span>
                </div>
              )}
            </div>
          ) : (
            <div>
              <div
                onClick={() => !extracting && fileInputRef.current?.click()}
                onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (e.dataTransfer.files?.[0]) handleFileUpload(e.dataTransfer.files[0]);
                }}
                className={`border-2 border-dashed rounded-lg p-8 text-center cursor-pointer transition-colors ${
                  extracting ? "border-green-300 bg-green-50/30" : "border-[#e0e0e0] hover:border-green-400"
                }`}
              >
                {extracting ? (
                  <div>
                    <Loader2 className="w-6 h-6 text-green-600 mx-auto mb-2 animate-spin" />
                    <p className="text-sm text-[#333]">Reading file...</p>
                  </div>
                ) : materialFile ? (
                  <div>
                    <FileText className="w-6 h-6 text-green-600 mx-auto mb-2" />
                    <p className="text-sm font-medium text-[#333]">{materialFile.name}</p>
                    <p className="text-xs text-[#999] mt-0.5">{(materialFile.size / 1024).toFixed(1)} KB — Click to replace</p>
                  </div>
                ) : (
                  <div>
                    <Upload className="w-6 h-6 text-[#999] mx-auto mb-2" />
                    <p className="text-sm text-[#333]">Click to upload or drag and drop</p>
                    <p className="text-xs text-[#999] mt-0.5">PDF, DOCX, TXT{sourceMode === "exam" ? ", or exam photo" : ""} — up to {MAX_UPLOAD_MB} MB</p>
                  </div>
                )}
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx,.doc,.txt,.png,.jpg,.jpeg,.webp,.heic"
                onChange={(e) => e.target.files?.[0] && handleFileUpload(e.target.files[0])}
                className="hidden"
              />
              {extractWarning && (
                <div className="mt-2 p-2 bg-amber-50 border border-amber-200 text-amber-700 text-xs rounded flex items-center gap-2">
                  <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" /> {extractWarning}
                </div>
              )}
              {materialFile && !extracting && (materialFileBase64 || materialText.trim()) && (
                <div className="mt-2 p-2 bg-green-50 border border-green-200 text-green-700 text-xs rounded flex items-center gap-2">
                  <CheckCircle className="w-3.5 h-3.5 flex-shrink-0" /> File ready
                </div>
              )}
            </div>
          )}
        </div>

        {/* Quiz config */}
        <div className="app-card">
          <label className="block text-sm font-semibold mb-3 text-[#333]">Quiz settings</label>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-[#666] mb-1">Title</label>
              <input
                type="text"
                value={quizTitle}
                onChange={(e) => setQuizTitle(e.target.value)}
                placeholder={materialTitle || "e.g. Biology Chapter 4"}
                className="input-field text-sm"
              />
            </div>

            {sourceMode === "material" && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#666] mb-1">Number of questions</label>
                <input
                  type="number"
                  value={questionCount}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (val > 0) setQuestionCount(val);
                  }}
                  min={1}
                  max={200}
                  className="input-field text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#666] mb-1">Time limit (min)</label>
                <input
                  type="number"
                  value={timeLimit}
                  onChange={(e) => setTimeLimit(e.target.value ? Number(e.target.value) : "")}
                  placeholder="None"
                  min={1}
                  max={180}
                  className="input-field text-sm"
                />
              </div>
            </div>
            )}

            {sourceMode === "exam" && (
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-xs font-medium text-[#666] mb-1">Time limit (min)</label>
                  <input
                    type="number"
                    value={timeLimit}
                    onChange={(e) => setTimeLimit(e.target.value ? Number(e.target.value) : "")}
                    placeholder="None"
                    min={1}
                    max={180}
                    className="input-field text-sm"
                  />
                </div>
              </div>
            )}

            {/* Question types — only for generation; exam questions keep their original format */}
            {sourceMode === "material" && (
            <div>
              <label className="block text-xs font-medium text-[#666] mb-2">Question types</label>
              <div className="flex flex-wrap gap-2">
                {[
                  { value: "multiple_choice", label: "Multiple choice" },
                  { value: "true_false", label: "True / False" },
                  { value: "short_answer", label: "Short answer" },
                  { value: "fill_blank", label: "Fill in the blank" },
                  { value: "theory", label: "Theory" },
                ].map((t) => (
                  <button
                    key={t.value}
                    type="button"
                    onClick={() => {
                      setQuestionTypes((prev) =>
                        prev.includes(t.value)
                          ? prev.filter((v) => v !== t.value)
                          : [...prev, t.value]
                      );
                    }}
                    className={`px-3 py-1.5 rounded border text-xs font-medium transition-colors ${
                      questionTypes.includes(t.value)
                        ? "border-green-500 bg-green-50 text-green-700"
                        : "border-[#e0e0e0] bg-white text-[#666] hover:border-[#ccc]"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
            )}

            {/* Custom instructions */}
            {sourceMode === "material" && (
            <div>
              <label className="block text-xs font-medium text-[#666] mb-1">Custom instructions (optional)</label>
              <textarea
                value={customInstructions}
                onChange={(e) => setCustomInstructions(e.target.value)}
                placeholder="e.g. Focus on chapters 3-5, make questions harder, include more application-based questions..."
                rows={2}
                className="input-field text-sm resize-y"
              />
            </div>
            )}
            {sourceMode === "exam" && (
              <p className="text-xs text-[#666] bg-[#f8f8f8] border border-[#e0e0e0] rounded p-3">
                Questions come exactly as they appear on your exam paper — type, wording, and answers are preserved, so there&apos;s nothing to configure here.
              </p>
            )}
            <label className="flex items-center gap-2 cursor-pointer text-xs font-medium text-[#333]">
              <input
                type="checkbox"
                checked={shuffleQuestions}
                onChange={(e) => setShuffleQuestions(e.target.checked)}
                className="w-3.5 h-3.5 accent-green-600 rounded"
              />
              Shuffle question order
            </label>
          </div>

          {/* Quiz mode selector */}
          <div className="mt-4 pt-4 border-t border-[#e0e0e0]">
            <label className="block text-xs font-medium text-[#666] mb-2">Who is this quiz for?</label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {[
                { value: "self" as const, label: "Just me", desc: "Self-study" },
                { value: "host" as const, label: "Others", desc: "Share with class" },
                { value: "both" as const, label: "All of us", desc: "Me + others" },
              ].map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setQuizMode(opt.value)}
                  className={`py-2.5 px-2 rounded border text-center transition-colors ${
                    quizMode === opt.value
                      ? "border-green-500 bg-green-50 text-green-700"
                      : "border-[#e0e0e0] bg-white text-[#666] hover:border-[#ccc]"
                  }`}
                >
                  <span className="block text-xs font-semibold">{opt.label}</span>
                  <span className="block text-[10px] text-[#999] mt-0.5">{opt.desc}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Start & End time — only for host/both modes */}
          {quizMode !== "self" && (
            <div className="mt-4 pt-4 border-t border-[#e0e0e0]">
              <label className="block text-xs font-medium text-[#666] mb-2">Schedule</label>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] text-[#999] mb-1">Start time</label>
                  <input
                    type="datetime-local"
                    value={startsAt}
                    onChange={(e) => setStartsAt(e.target.value)}
                    className="input-field text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-[#999] mb-1">End time</label>
                  <input
                    type="datetime-local"
                    value={endsAt}
                    onChange={(e) => setEndsAt(e.target.value)}
                    min={startsAt || undefined}
                    className="input-field text-xs"
                  />
                </div>
              </div>
              <p className="text-[10px] text-[#999] mt-1.5">Leave empty for no time restrictions</p>
            </div>
          )}
        </div>

        {/* Generate button */}
        <button
          onClick={handleGenerate}
          disabled={(!materialText.trim() && !(materialFileBase64 && materialFileType)) || generating}
          data-pending={generating || undefined}
          className="btn-primary w-full min-h-[48px] py-2.5 text-sm flex items-center justify-center gap-2 disabled:opacity-60"
        >
          {generating ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              {imageStatus
                ? "Drawing pictures..."
                : sourceMode === "exam"
                  ? "Extracting exam..."
                  : "Generating questions..."}
              <span className="tabular-nums opacity-80">{elapsedSeconds}s</span>
            </>
          ) : (
            sourceMode === "exam" ? "Extract questions from exam" : "Generate questions"
          )}
        </button>

        {generating && (
          <p className="text-[11px] text-[var(--ink-faint)] text-center -mt-2">
            {imageStatus ||
              (elapsedSeconds < 5
                ? "Reading your material…"
                : elapsedSeconds < 12
                  ? "Writing and checking questions…"
                  : "Almost done — longer material takes a little more time.")}
            {" "}Keep this tab open.
          </p>
        )}

        {generateError && (
          <div className="p-3 bg-red-50 border border-red-200 text-red-600 text-xs rounded flex items-center gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" /> {generateError}
          </div>
        )}

        {generateNotice && (
          <div className="p-3 bg-amber-50 border border-amber-200 text-amber-700 text-xs rounded flex items-center gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" /> {generateNotice}
          </div>
        )}
        </>
        )}

        {editId && !builderOpen && (
          <button
            type="button"
            onClick={() => setBuilderOpen(true)}
            className="w-full py-2.5 border border-dashed border-[#ccc] rounded-lg text-xs font-medium text-[#666] hover:border-green-400 hover:text-green-600 transition-colors"
          >
            + Generate more questions from material
          </button>
        )}

        {/* Generated questions */}
        {questions.length > 0 && (
          <div className="space-y-3">
            {/* The paper itself is only worth showing when it is going to other
                people. "Just me" and "All of us" publish straight from here,
                so they get a count instead of the full question preview. */}
            {quizMode === "host" ? (
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[var(--ink)]">
                  {editId ? `${questions.length} question${questions.length === 1 ? "" : "s"}` : `${questions.length} questions generated`}
                </h2>
                <span className="text-xs text-[#999]">Edit or delete as needed</span>
              </div>
            ) : (
              <div className="app-card">
                <h2 className="text-sm font-bold text-[var(--ink)]">
                  {questions.length} questions ready
                </h2>
                <p className="text-xs text-[#666] mt-1">
                  {quizMode === "self"
                    ? "Saved to your own quizzes — start it whenever you like."
                    : "Published for everyone — you and anyone with the code can take it."}
                </p>
              </div>
            )}

            {quizMode === "host" && questions.map((q, idx) => (
              <div key={idx} className="app-card">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 flex-1 min-w-0">
                    <span className="w-6 h-6 rounded-full bg-slate-100 text-slate-600 text-xs font-bold flex items-center justify-center flex-shrink-0 mt-0.5">
                      {idx + 1}
                    </span>                  <div className="flex-1 min-w-0">
                      {editingIdx === idx ? (
                        <>
                          <input
                            type="text"
                            value={q.question}
                            onChange={(e) => updateQuestion(idx, "question", e.target.value)}
                            placeholder="Question text"
                            className="input-field mb-2 text-sm font-medium"
                          />
                          <select
                            value={q.type}
                            onChange={(e) => {
                              // Answers do not translate between types: a
                              // leftover multiple-choice index would become a
                              // theory "model answer" and be marked against.
                              const next = e.target.value;
                              const wasTheory = q.type === "theory";
                              setQuestions((prev) =>
                                prev.map((qq, i) =>
                                  i === idx
                                    ? {
                                        ...qq,
                                        type: next,
                                        correctAnswer:
                                          next === "theory" || wasTheory ? "" : qq.correctAnswer,
                                        explanation:
                                          next === "theory" || wasTheory ? "" : qq.explanation,
                                        options: next === "theory" ? undefined : qq.options,
                                      }
                                    : qq
                                )
                              );
                            }}
                            className="input-field mb-2 text-xs"
                          >
                            <option value="multiple_choice">Multiple choice</option>
                            <option value="true_false">True / False</option>
                            <option value="short_answer">Short answer</option>
                            <option value="fill_blank">Fill in the blank</option>
                            <option value="theory">Theory</option>
                          </select>
                          {q.type === "multiple_choice" && q.options && (
                            <div className="space-y-1.5 mb-2">
                              {q.options.map((opt, oi) => (
                                <div key={oi} className="flex items-center gap-2 min-h-[42px]">
                                  <button
                                    onClick={() => setCorrectAnswer(idx, oi)}
                                    className={`w-6 h-6 rounded-full border text-[11px] flex items-center justify-center flex-shrink-0 ${
                                      String(oi) === q.correctAnswer
                                        ? "border-green-500 bg-green-500 text-white"
                                        : "border-[#ccc] text-[#999]"
                                    }`}
                                    title="Mark as correct"
                                    aria-label={`Mark option ${String.fromCharCode(65 + oi)} of question ${idx + 1} as the correct answer`}
                                    aria-pressed={String(oi) === q.correctAnswer}
                                  >
                                    {String.fromCharCode(65 + oi)}
                                  </button>
                                  <input
                                    type="text"
                                    value={opt}
                                    onChange={(e) => updateQuestionOptions(idx, oi, e.target.value)}
                                    placeholder={`Option ${String.fromCharCode(65 + oi)}`}
                                    className="input-field text-xs flex-1 h-10"
                                  />
                                </div>
                              ))}
                            </div>
                          )}
                          {q.type === "true_false" && (
                            <div className="flex gap-2 mb-2">
                              {["true", "false"].map((val) => (
                                <button
                                  key={val}
                                  onClick={() => updateQuestion(idx, "correctAnswer", val)}
                                  className={`flex-1 py-1.5 rounded border text-xs font-medium ${
                                    q.correctAnswer === val
                                      ? "border-green-500 bg-green-50 text-green-700"
                                      : "border-[#e0e0e0] text-[#666]"
                                  }`}
                                >
                                  {val === "true" ? "True" : "False"}
                                </button>
                              ))}
                            </div>
                          )}
                          {(q.type === "short_answer" || q.type === "fill_blank") && (
                            <input
                              type="text"
                              value={q.correctAnswer}
                              onChange={(e) => updateQuestion(idx, "correctAnswer", e.target.value)}
                              placeholder="Correct answer"
                              className="input-field text-xs mb-2"
                            />
                          )}
                          {q.type === "theory" ? (
                            <>
                              <label className="block text-[10px] text-[#999] mb-0.5">Model answer</label>
                              <textarea
                                value={q.correctAnswer}
                                onChange={(e) => updateQuestion(idx, "correctAnswer", e.target.value)}
                                placeholder="A full-credit answer — student answers are marked by closeness to this."
                                rows={4}
                                className="input-field text-xs w-full resize-y mb-2"
                              />
                              <label className="block text-[10px] text-[#999] mb-0.5">Expected points</label>
                              <textarea
                                value={q.explanation}
                                onChange={(e) => updateQuestion(idx, "explanation", e.target.value)}
                                placeholder="Key points a good answer should cover — these explain the mark."
                                rows={3}
                                className="input-field text-xs w-full resize-y"
                              />
                            </>
                          ) : (
                            <input
                              type="text"
                              value={q.explanation}
                              onChange={(e) => updateQuestion(idx, "explanation", e.target.value)}
                              placeholder="Explanation (shown after submission)"
                              className="input-field text-xs"
                            />
                          )}
                          <div className="mt-2">
                            <textarea
                              value={q.preamble ?? ""}
                              onChange={(e) => updateQuestion(idx, "preamble", e.target.value || null)}
                              placeholder="Optional passage or case this question is based on (shown above the question)"
                              rows={3}
                              maxLength={1200}
                              className="input-field text-xs w-full resize-y"
                            />
                            <div className="flex items-center justify-between mt-1 gap-2 flex-wrap">
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => applyPreamble(idx, true)}
                                  disabled={!(q.preamble ?? "").trim()}
                                  className="text-[11px] text-[#006633] hover:underline disabled:text-[#bbb] disabled:no-underline"
                                >
                                  Use for all questions
                                </button>
                                <button
                                  type="button"
                                  onClick={() => applyPreamble(idx, false)}
                                  disabled={!(q.preamble ?? "").trim() || idx + 1 >= questions.length}
                                  className="text-[11px] text-[#006633] hover:underline disabled:text-[#bbb] disabled:no-underline"
                                >
                                  Use for the next 3
                                </button>
                              </div>
                              <span className="text-[10px] text-[#aaa]">
                                {(q.preamble ?? "").length}/1200
                              </span>
                            </div>
                          </div>
                          <FigureEditor
                            figure={q.figure}
                            question={q.question}
                            onChange={(fig) => updateQuestion(idx, "figure", fig)}
                          />
                        </>
                      ) : (
                        <>
                          <p className="font-medium text-sm text-[#333]">{cleanText(q.question)}</p>
                          {q.preamble && (
                            <p className="mt-1.5 text-xs text-[#555] border-l-2 border-[#0d6b3d] bg-[#f5f7f6] pl-2 py-1 whitespace-pre-line rounded-r">
                              {cleanText(q.preamble)}
                            </p>
                          )}
                          <span className="inline-block text-[10px] px-1.5 py-0.5 bg-slate-100 text-[#666] rounded mt-1">
                            {q.type.replace(/_/g, " ")}
                          </span>
                          {q.options && q.type === "multiple_choice" && (
                            <div className="mt-1.5 space-y-0.5">
                              {q.options.map((opt, oi) => {
                                const isCorrect = String(oi) === q.correctAnswer;
                                return (
                                  <div
                                    key={oi}
                                    className={`text-xs px-2.5 py-1 rounded ${
                                      isCorrect ? "bg-green-50 text-green-700 font-medium" : "text-[#666]"
                                    }`}>
                                    {String.fromCharCode(65 + oi)}. {cleanText(opt)}
                                    {isCorrect && " ✓"}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                          {q.type === "true_false" && (
                            <p className="text-xs text-[#666] mt-1">
                              Answer: <span className="font-medium text-green-700">{q.correctAnswer === "true" ? "True" : "False"}</span>
                            </p>
                          )}
                          {(q.type === "short_answer" || q.type === "fill_blank") && q.correctAnswer && (
                            <p className="text-xs text-[#666] mt-1">
                              Answer: <span className="font-medium text-green-700">{cleanText(q.correctAnswer)}</span>
                            </p>
                          )}
                          {q.type === "theory" && (
                            <div className="mt-1.5">
                              <p className="text-xs text-[#666]">
                                Model answer:{" "}
                                <span className="font-medium text-green-700 whitespace-pre-line">
                                  {cleanText(q.correctAnswer || "—")}
                                </span>
                              </p>
                              <p className="text-[10px] text-[#999] mt-0.5">Student answers are marked against this</p>
                            </div>
                          )}
                          {q.figure && <QuestionFigure figure={q.figure} />}
                          {q.explanation && (
                            <p className="mt-1.5 text-xs text-[#666] bg-[#f8f8f8] rounded px-2.5 py-1.5">
                              {cleanText(q.explanation)}
                            </p>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-0.5 flex-shrink-0">
                    <button
                      onClick={() => setEditingIdx(editingIdx === idx ? null : idx)}
                      className="p-1.5 rounded hover:bg-slate-100 text-[#999] hover:text-[#333]"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => deleteQuestion(idx)}
                      className="p-1.5 rounded hover:bg-red-50 text-[#999] hover:text-red-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}

            {/* Add question manually */}
            {quizMode === "host" && (
              <button
                onClick={addManualQuestion}
                className="w-full py-2 border border-dashed border-[#ccc] rounded-lg text-xs font-medium text-[#666] hover:border-green-400 hover:text-green-600 transition-colors"
              >
                + Add question manually
              </button>
            )}

            {/* Publish — sticks near the bottom of the viewport like the quiz
                player's Submit, so the action never scrolls away on a long
                list of questions. */}
            <div className="sticky bottom-[calc(72px_+_env(safe-area-inset-bottom))] sm:bottom-3 z-10 -mx-1 px-1 pt-2 pb-2 bg-[var(--background)] backdrop-blur">
              <button
                onClick={handlePublish}
                disabled={publishing || questions.length === 0}
                data-pending={publishing || undefined}
                className="btn-primary w-full min-h-[48px] py-2.5 text-sm flex items-center justify-center gap-2 shadow-lg disabled:opacity-60"
              >
                {publishing ? (
                  <><Loader2 className="w-4 h-4 animate-spin" /> {editId ? "Saving..." : "Publishing..."}</>
                ) : editId ? (
                  `Save changes (${questions.length} questions)`
                ) : (
                  `Publish quiz (${questions.length} questions)`
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
