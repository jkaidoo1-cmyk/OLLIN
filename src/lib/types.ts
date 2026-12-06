// =============================================
// Database Types (auto-generate with: npx supabase gen types typescript --local > src/lib/types.ts)
// =============================================

export interface Program {
  id: string;
  code: string;
  name: string;
  department: string | null;
  description: string | null;
  created_at: string;
  updated_at: string;
}

export interface Profile {
  id: string;
  email: string;
  full_name: string | null;
  role: "student" | "admin";
  program_id: string | null;
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface Course {
  id: string;
  code: string;
  name: string;
  description: string | null;
  department: string | null;
  program_id: string | null;
  year?: number | null;
  /** 1 or 2; null when the course has not been placed in a semester. */
  semester?: number | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface Material {
  id: string;
  owner_id: string;
  title: string;
  file_url: string | null;
  file_type: string | null;
  extracted_text: string | null;
  char_count: number;
  created_at: string;
}

export interface Quiz {
  id: string;
  host_id: string;
  title: string;
  description: string | null;
  share_code: string;
  time_limit_minutes: number | null;
  max_attempts: number;
  show_answers_after: "after_each" | "after_completion" | "never";
  shuffle_questions: boolean;
  shuffle_options: boolean;
  passing_score: number;
  starts_at: string | null;
  ends_at: string | null;
  status: "draft" | "published" | "active" | "completed" | "archived";
  course_id: string | null;
  material_id: string | null;
  created_at: string;
  updated_at: string;
  /** The correct answers for the quiz's questions, keyed by question id. */
  answer_key?: Record<string, string> | null;
}

/**
 * Every question type the app can store. `theory` is free-response: it has no
 * options and no single key, and is marked by AI against `correct_answer`
 * (the model answer) and `explanation` (the expected points).
 */
export type QuestionType =
  | "multiple_choice"
  | "true_false"
  | "short_answer"
  | "fill_blank"
  | "theory";

export interface Question {
  id: string;
  quiz_id: string;
  question_text: string;
  question_type: QuestionType;
  options: string[] | null;
  correct_answer: string;
  explanation: string | null;
  topic: string | null;
  difficulty: "easy" | "medium" | "hard";
  marks: number;
  order_index: number;
  created_at: string;
  /** The exact text of the correct option, preserved from exam extraction. */
  answer_key?: string | null;
  /** Data the question refers to (a chart), drawn client-side as SVG. */
  figure?: import("./question-figure").QuestionFigure | null;
  /** Optional passage/case printed above the question. */
  preamble?: string | null;
}

export interface QuizAttempt {
  id: string;
  quiz_id: string;
  participant_id: string | null;
  participant_email?: string | null;
  participant_name: string | null;
  started_at: string;
  completed_at: string | null;
  time_taken_seconds: number | null;
  total_questions: number;
  correct_answers: number;
  score_percentage: number;
  marks_earned: number;
  marks_total: number;
  status: "in_progress" | "completed" | "timed_out" | "abandoned";
  created_at: string;
  /** Photos of working the student attached, keyed by question id (data URLs). */
  answer_images?: Record<string, string> | null;
}

export interface AttemptAnswer {
  id: string;
  attempt_id: string;
  question_id: string;
  selected_answer: string | null;
  is_correct: boolean | null;
  marks_awarded: number;
  answered_at: string;
}

// =============================================
// API / AI Types
// =============================================

export interface GeneratedQuestion {
  type: QuestionType;
  question: string;
  options?: string[];
  /** For `theory`, this is the model answer the AI marks against. */
  correctAnswer: string;
  answerKey?: string;
  explanation: string;
  topic?: string;
  difficulty?: "easy" | "medium" | "hard";
  marks?: number;
}

export interface QuizCreationInput {
  title: string;
  description?: string;
  course_id?: string;
  material_id?: string;
  material_text?: string;
  question_count: number;
  question_types: QuestionType[];
  time_limit_minutes?: number;
  max_attempts: number;
  show_answers_after: "after_each" | "after_completion" | "never";
  shuffle_questions: boolean;
  shuffle_options: boolean;
  passing_score: number;
  starts_at?: string;
  ends_at?: string;
}

// =============================================
// Quiz Stats for Host Dashboard
// =============================================

export interface QuizStats {
  quiz: Quiz;
  total_attempts: number;
  completed_attempts: number;
  average_score: number;
  average_time_seconds: number;
  highest_score: number;
  lowest_score: number;
  question_stats: {
    question_id: string;
    question_text: string;
    correct_percentage: number;
    total_answers: number;
  }[];
}
