import { Course, Quiz } from "./types";
import { readAllPages } from "./supabase-paged";

/**
 * The signed-in user's own quizzes plus the course list their page filters by.
 *
 * Shared by /api/my-quizzes and /api/my-quizzes/delta. Both tables are read in
 * parallel: this screen used to resolve the session through Supabase auth and
 * then issue two more queries in sequence, so opening it waited on three round
 * trips with nothing painted.
 */

export type MyQuizRow = Quiz & { [key: string]: unknown };
export type CourseRow = Course & { [key: string]: unknown };

export async function readMyQuizzes(session: {
  id: string;
}): Promise<{ quizzes: MyQuizRow[]; courses: CourseRow[] }> {
  let quizzes: MyQuizRow[] = [];
  let courses: CourseRow[] = [];

  try {
    const { createAdminClient } = await import("@/lib/supabase/server");
    const admin = await createAdminClient();
    if (admin) {
      // Page through the host's quizzes: Supabase returns at most 1000 rows
      // per read, and an admin can host more than that.
      const quizResult = await readAllPages<MyQuizRow>((from, to) =>
        admin
          .from("quizzes")
          .select("*")
          .eq("host_id", session.id)
          .order("created_at", { ascending: false })
          .order("id", { ascending: true })
          .range(from, to)
      );
      if (!quizResult.error && quizResult.data) quizzes = quizResult.data;
      // Courses exceed 1000 rows, so read every page; a single select cut the
      // list at 1000 and hid courses from the page's filters.
      const courseRows: CourseRow[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await admin
          .from("courses")
          .select("*")
          .order("id", { ascending: true })
          .range(from, from + 999);
        if (error) break;
        courseRows.push(...((data || []) as CourseRow[]));
        if (!data || data.length < 1000) break;
      }
      courses = courseRows;
    }
  } catch (error) {
    console.error("my-quizzes: Supabase read failed", error);
  }

  // Quizzes kept in the file store (local/dev hosts, or older rows) belong to
  // the same person and would otherwise look deleted.
  try {
    const { readServerQuizzes } = await import("@/lib/data");
    const seen = new Set(quizzes.map((q) => q.id));
    for (const q of readServerQuizzes() as unknown as MyQuizRow[]) {
      if (q.host_id === session.id && !seen.has(q.id)) quizzes.push(q);
    }
  } catch (error) {
    console.error("my-quizzes: file store read failed", error);
  }

  return { quizzes, courses };
}
