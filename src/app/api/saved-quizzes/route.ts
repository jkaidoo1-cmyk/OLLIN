import { NextRequest, NextResponse } from "next/server";
import { existsSync, readFileSync } from "fs";
import { join } from "path";
import {
  readSavedQuizzes,
  writeSavedQuizzes,
  type SavedQuizLink,
} from "@/lib/local-saved-quizzes";
import { getSessionAdmin } from "@/lib/session";
import { recordAdminAction } from "@/lib/audit";
import { createAdminClient } from "@/lib/supabase/server";
import { isEphemeralHost } from "@/lib/server-host";
import { findCourse, siblingCourseIds } from "@/lib/course-siblings";
import type { Course } from "@/lib/types";

/**
 * Saved quiz↔course links.
 * - Supabase configured → read/write the `saved_quizzes` table (service-role writes).
 * - Otherwise → the server-side JSON file (single source of truth in file mode).
 *
 * A course exists once per class, each under that class's code, so a quiz saved
 * to one class's row is written to every class's row for the same course — see
 * course-siblings.ts. Otherwise the quiz reached whichever class the admin
 * happened to pick and no other.
 */

/** Courses from whichever store is live, for resolving a row's siblings. */
async function loadCourses(): Promise<Course[]> {
  const list: Course[] = [];
  try {
    const { getCourses } = await import("@/lib/data");
    list.push(...(await getCourses(false)));
  } catch { /* file mode, or the database is unreachable */ }
  if (!isEphemeralHost()) {
    try {
      const path = join(process.cwd(), ".ollin-courses.json");
      if (existsSync(path)) list.push(...(JSON.parse(readFileSync(path, "utf-8")) as Course[]));
    } catch { /* optional store */ }
  }
  const byId = new Map<string, Course>();
  for (const course of list) if (course?.id) byId.set(course.id, course);
  return [...byId.values()];
}

/** The course ids a save to `courseId` has to reach. */
async function targetsFor(courseId: string): Promise<string[]> {
  try {
    const courses = await loadCourses();
    const course = findCourse(courses, courseId);
    return siblingCourseIds(course, courses);
  } catch {
    return [];
  }
}

async function sbReadSaved(): Promise<SavedQuizLink[] | null> {
  const supabase = await createAdminClient();
  if (!supabase) return null;
  // Supabase returns at most 1000 rows per select. There are more links than
  // that, so read every page; the old single select cut the list at 1000 and
  // made later quizzes look like they were not in Test quizzes.
  const rows: SavedQuizLink[] = [];
  const PAGE = 1000;
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("saved_quizzes")
      .select("quiz_id, course_id, saved_at")
      .order("quiz_id")
      .order("course_id")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data || []));
    if (!data || data.length < PAGE) break;
  }
  return rows.map((r) => ({
    quiz_id: r.quiz_id,
    course_id: r.course_id,
    saved_at: r.saved_at,
  }));
}

// GET — list all saved quiz↔course links (public read; students use this)
export async function GET() {
  try {
    const sb = await sbReadSaved();
    if (sb) return NextResponse.json({ saved: sb });
    return NextResponse.json({ saved: readSavedQuizzes() });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to fetch saved quizzes" },
      { status: 500 }
    );
  }
}

// POST — save a quiz to a course (idempotent) — admin only
export async function POST(request: NextRequest) {
  const admin = await getSessionAdmin(request);
  try {
    if (!admin) {
      return NextResponse.json({ error: "Admin access required" }, { status: 403 });
    }
    const body = await request.json();
    const { quiz_id, course_id } = body;

    if (!quiz_id || !course_id) {
      return NextResponse.json(
        { error: "quiz_id and course_id are required" },
        { status: 400 }
      );
    }

    // The class the admin picked plus every other class that takes the same
    // course, so each of them finds it under its own course code.
    const targets = await targetsFor(course_id);
    const courseIds = targets.length ? targets : [course_id];

    const supabase = await createAdminClient();
    if (supabase) {
      // Insert is idempotent thanks to the unique(quiz_id, course_id) constraint.
      const { error } = await supabase
        .from("saved_quizzes")
        .upsert(
          courseIds.map((id) => ({ quiz_id, course_id: id })),
          { onConflict: "quiz_id,course_id", ignoreDuplicates: true }
        );
      if (error) throw new Error(error.message);
      await recordAdminAction(
        request,
        admin,
        "quiz.save",
        "quiz",
        quiz_id,
        `Saved quiz to course ${course_id} (+${courseIds.length - 1} other classes)`
      );
      return NextResponse.json({ success: true, course_ids: courseIds });
    }

    const links = readSavedQuizzes();
    const at = new Date().toISOString();
    for (const id of courseIds) {
      if (links.some((l) => l.quiz_id === quiz_id && l.course_id === id)) continue;
      links.push({ quiz_id, course_id: id, saved_at: at });
    }
    writeSavedQuizzes(links);
    await recordAdminAction(
      request,
      admin,
      "quiz.save",
      "quiz",
      quiz_id,
      `Saved quiz to course ${course_id} (+${courseIds.length - 1} other classes)`
    );
    return NextResponse.json({ success: true, course_ids: courseIds });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to save quiz" },
      { status: 500 }
    );
  }
}

// DELETE — remove a quiz from a course — admin only
export async function DELETE(request: NextRequest) {
  const admin = await getSessionAdmin(request);
  try {
    if (!admin) {
      return NextResponse.json({ error: "Admin access required" }, { status: 403 });
    }
    const { searchParams } = new URL(request.url);
    const quiz_id = searchParams.get("quiz_id");
    const course_id = searchParams.get("course_id");

    if (!quiz_id || !course_id) {
      return NextResponse.json(
        { error: "quiz_id and course_id are required" },
        { status: 400 }
      );
    }

    const supabase = await createAdminClient();
    if (supabase) {
      const { error } = await supabase
        .from("saved_quizzes")
        .delete()
        .eq("quiz_id", quiz_id)
        .eq("course_id", course_id);
      if (error) throw new Error(error.message);
      return NextResponse.json({ success: true });
    }

    const links = readSavedQuizzes().filter(
      (l) => !(l.quiz_id === quiz_id && l.course_id === course_id)
    );
    writeSavedQuizzes(links);
    await recordAdminAction(request, admin, "quiz.unsave", "quiz", quiz_id, `Removed quiz from course ${course_id}`);
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to unsave quiz" },
      { status: 500 }
    );
  }
}
