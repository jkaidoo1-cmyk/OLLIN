import { NextRequest, NextResponse } from "next/server";
import { getQuizByCode, readServerQuizzes } from "@/lib/data";
import type { Quiz, Question } from "@/lib/types";
import { serverGetLocalQuizByCode } from "@/lib/server-local";
import { isEphemeralHost, isLocalRequest } from "@/lib/server-host";
import { serverError } from "@/lib/api-errors";
import { shareCodeCandidates, normalizeShareCode } from "@/lib/share-code";

// POST — join a quiz by share code
export async function POST(request: NextRequest) {
  try {
    const local = isLocalRequest(request);
    const body = await request.json();
    const { code } = body;

    if (!code || !code.trim()) {
      return NextResponse.json(
        { error: "Quiz code is required" },
        { status: 400 }
      );
    }

    const norm = normalizeShareCode(code);
    let quiz: Quiz | null = null;

    // 1. Check Supabase via admin client (handles published quizzes in Supabase)
    try {
      const { createAdminClient } = await import("@/lib/supabase/server");
      const admin = await createAdminClient();
      if (admin) {
        let sbQuiz = null;
        // Indexed lookup on the stored code: the typed form, the dashless
        // form, and dashed forms at each split point (stored codes keep a
        // dash, e.g. "OLLIN-75B923"). This avoids reading every quiz row.
        const { data: matches, error } = await admin
          .from("quizzes")
          .select("*")
          .in("share_code", shareCodeCandidates(code))
          .limit(1);
        if (!error && matches && matches.length > 0) sbQuiz = matches[0];
        if (!sbQuiz && norm) {
          // Normalized lookup — page through every quiz, not just the newest
          // 1000 rows Supabase returns in one read.
          const { readAllPages } = await import("@/lib/supabase-paged");
          const { data: all, error: allError } = await readAllPages<Quiz>((from, to) =>
            admin.from("quizzes").select("*").order("id", { ascending: true }).range(from, to)
          );
          if (!allError && all) {
            sbQuiz = all.find((q) =>
              (q.share_code || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase() === norm
            ) || null;
          }
        }
        if (sbQuiz) quiz = sbQuiz as Quiz;
      }
    } catch { /* Supabase optional */ }

    // 2. Check local file store
    if (!quiz && !isEphemeralHost()) {
      try {
        const fileQuizzes = readServerQuizzes();
        quiz = fileQuizzes.find((q) =>
          (q.share_code || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase() === norm
        ) || null;
      } catch { /* file optional */ }
    }

    // 3. Check hardcoded built-in test quiz (TST-101 etc.)
    if (!quiz) {
      quiz = serverGetLocalQuizByCode(code.trim()) || null;
    }

    // 4. Last resort: legacy getQuizByCode (covers edge cases)
    if (!quiz) {
      try {
        quiz = await getQuizByCode(code, local);
      } catch { /* ignore */ }
    }

    if (!quiz) {
      return NextResponse.json(
        { error: "Quiz not found. Check the code and try again." },
        { status: 404 }
      );
    }

    if (quiz.status === "draft" || quiz.status === "archived") {
      return NextResponse.json(
        { error: "This quiz is not available yet." },
        { status: 403 }
      );
    }

    // Get questions: try Supabase first, then file/hardcoded
    let allQuestions: Question[] = [];
    try {
      const { createAdminClient } = await import("@/lib/supabase/server");
      const admin = await createAdminClient();
      if (admin) {
        const { data, error } = await admin
          .from("questions")
          .select("*")
          .eq("quiz_id", quiz.id)
          .order("order_index", { ascending: true });
        if (!error && data) allQuestions = data;
      }
    } catch { /* Supabase optional */ }
    if (allQuestions.length === 0) {
      try {
        allQuestions = (await import("@/lib/data")).readServerQuestions()
          .filter((q) => q.quiz_id === quiz.id);
      } catch { /* file optional */ }
    }
    if (allQuestions.length === 0) {
      const { serverGetLocalQuestions } = await import("@/lib/server-local");
      allQuestions = serverGetLocalQuestions(quiz.id);
    }

    const questions = allQuestions.map((q) => ({
      id: q.id,
      question_text: q.question_text,
      question_type: q.question_type,
      options: q.options,
      topic: q.topic,
      difficulty: q.difficulty,
      marks: q.marks,
      order_index: q.order_index,
    }));

    return NextResponse.json({
      quiz: {
        id: quiz.id,
        title: quiz.title,
        description: quiz.description,
        time_limit_minutes: quiz.time_limit_minutes,
        max_attempts: quiz.max_attempts,
        shuffle_questions: quiz.shuffle_questions,
        passing_score: quiz.passing_score,
        total_questions: questions.length,
      },
      questions,
    });
  } catch (error) {
    return serverError("quizzes.join", error, {
      message: "We couldn't open this quiz. Check the code and try again.",
    });
  }
}
