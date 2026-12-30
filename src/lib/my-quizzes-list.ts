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
      // Quizzes kept in the file store (local/dev hosts, or older rows) belong
      // to the same person and would otherwise look deleted. Read them before
      // the course list so their courses are included too.
      try {
        const { readServerQuizzes } = await import("@/lib/data");
        const seen = new Set(quizzes.map((q) => q.id));
        for (const q of readServerQuizzes() as unknown as MyQuizRow[]) {
          if (q.host_id === session.id && !seen.has(q.id)) quizzes.push(q);
        }
      } catch (error) {
        console.error("my-quizzes: file store read failed", error);
      }
      // The page only needs the courses its own quizzes are filed under. The
      // whole catalogue (1,400+ rows, ~460 KB) was sent with every load, even
      // to a student who hosts no quizzes. Read just the referenced rows.
      const wanted = new Set(
        quizzes
          .map((q) => q.course_id)
          .filter((id): id is string => typeof id === "string" && id.length > 0)
      );
      const courseRows: CourseRow[] = [];
      const wantedIds = [...wanted];
      for (let i = 0; i < wantedIds.length; i += 100) {
        const { data, error } = await admin
          .from("courses")
          .select("*")
          .in("id", wantedIds.slice(i, i + 100))
          .order("id", { ascending: true });
        if (error) break;
        courseRows.push(...((data || []) as CourseRow[]));
      }
      courses = courseRows;
    } else {
      try {
        const { readServerQuizzes } = await import("@/lib/data");
        quizzes = (readServerQuizzes() as unknown as MyQuizRow[]).filter(
          (q) => q.host_id === session.id
        );
      } catch (error) {
        console.error("my-quizzes: file store read failed", error);
      }
    }
  } catch (error) {
    console.error("my-quizzes: Supabase read failed", error);
  }

  return { quizzes, courses };
}
