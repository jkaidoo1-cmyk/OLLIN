import { NextRequest, NextResponse } from "next/server";
import { readFileSync, existsSync } from "fs";
import { join } from "path";
import { writeJsonFileSafe } from "@/lib/safe-json-file";
import { recordAdminAction } from "@/lib/audit";
import { getSessionAdmin } from "@/lib/session";
import { isEphemeralHost } from "@/lib/server-host";
import type { Course } from "@/lib/types";

/** A course row as stored: `code` may be missing when the source has none. */
type CourseRow = Omit<Course, "code"> & { code?: string | null };

// Courses start empty — everything here is created by the admin.
const DEFAULT_COURSES: CourseRow[] = [];

function getCoursesPath() {
  return join(process.cwd(), ".ollin-courses.json");
}

function readLocalCourses(): CourseRow[] {
  const path = getCoursesPath();
  if (existsSync(path)) {
    try { return JSON.parse(readFileSync(path, "utf-8")) as CourseRow[]; } catch { /* ignore */ }
  }
  // Missing store: serve the in-memory default. Never seed by writing —
  // serverless filesystems (Vercel) are read-only and this used to throw
  // EROFS on every GET.
  return DEFAULT_COURSES;
}

function writeLocalCourses(courses: CourseRow[]) {
  // Read-only fs (Vercel): degrade gracefully; persistence comes from
  // Supabase once configured there.
  try { writeJsonFileSafe(getCoursesPath(), courses); } catch { /* read-only fs */ }
}

/**
 * The signed-in student's class, read server-side.
 *
 * The quizzes list has to show a student the courses their own class sits this
 * term, and a client-side guess is only as good as the browser's copy of the
 * account: when that came back without a programme the list fell back to every
 * class's courses, which is how Mechanical's MC 277 reached Chemical
 * Engineering students.
 */
async function studentScope() {
  try {
    const { getSessionUserFromCookieStore } = await import("@/lib/session");
    const user = await getSessionUserFromCookieStore();
    if (!user) return null;
    const { readLocalUsers } = await import("@/lib/local-users-store");
    const stored = readLocalUsers().find((u) => u.id === user.id);
    if (stored) {
      return {
        programId: stored.program_id ?? null,
        year: typeof stored.current_year === "number" ? stored.current_year : null,
        semester: typeof stored.current_semester === "number" ? stored.current_semester : null,
      };
    }
    const { createAdminClient } = await import("@/lib/supabase/server");
    const supabase = await createAdminClient();
    if (!supabase) return null;
    const { data } = await supabase
      .from("profiles")
      .select("program_id, current_year, current_semester")
      .eq("id", user.id)
      .single();
    return {
      programId: data?.program_id ?? null,
      year: typeof data?.current_year === "number" ? data.current_year : null,
      semester: typeof data?.current_semester === "number" ? data.current_semester : null,
    };
  } catch {
    return null;
  }
}

// GET — list all courses (or only the caller's own, with ?mine=1)
export async function GET(request: NextRequest) {
  try {
    // On a serverless host the file store is not durable, so a local-mode
    // request must not be routed to it — that is how deployed admin data
    // silently vanished.
    const local = request.headers.get("x-local-mode") === "true" && !isEphemeralHost();
    const programId = request.nextUrl.searchParams.get("program_id") || undefined;
    // ?semester=1|2 keeps only the courses a programme offers that semester.
    const semesterParam = request.nextUrl.searchParams.get("semester");
    const semester = semesterParam === "1" || semesterParam === "2" ? Number(semesterParam) : undefined;
    const bySemester = (list: CourseRow[]) =>
      semester === undefined ? list : list.filter((c) => c.semester === semester);

    /** The caller's own class and term: their programme's rows, this year, now. */
    const forStudent = async (list: CourseRow[]) => {
      if (request.nextUrl.searchParams.get("mine") !== "1") return list;
      const scope = await studentScope();
      if (!scope) return list;
      const sameYear = (c: CourseRow) => scope.year == null || c.year == null || c.year === scope.year;
      // The year applies either way: a second-year student never sits a
      // first- or third-year course, whichever class they are in.
      let rows = scope.year == null ? list : list.filter(sameYear);
      const mineThisYear = scope.programId
        ? rows.filter((c) => c.program_id === scope.programId)
        : [];
      if (scope.programId && mineThisYear.length) {
        rows = rows.filter((c) => !c.program_id || c.program_id === scope.programId);
        if (scope.semester != null) {
          rows = rows.filter((c) => !c.semester || c.semester === scope.semester);
        }
      }
      return rows;
    };

    if (local) {
      const all = readLocalCourses();
      const courses = !programId ? all : all.filter((c) => c.program_id === programId || !c.program_id);
      return NextResponse.json({ courses: await forStudent(bySemester(courses)) });
    }

    const { getCourses } = await import("@/lib/data");
    try {
      const courses = await getCourses(false, programId);
      // Merge in file-backed courses (created while Supabase was unreachable).
      // Without this, a course saved by the fallback path is persisted but
      // never listed again — it looks like the save was lost.
      try {
        // Dedupe by id and by code: the same course is seeded into both
        // stores, and listing it twice looks like a failed duplicate save.
        const knownIds = new Set(courses.map((c) => c.id));
        const knownCodes = new Set(
          courses.map((c) => String(c.code || "").toUpperCase())
        );
        // Ephemeral host: the file is per-instance, so it must not be merged.
        for (const localCourse of isEphemeralHost() ? [] : readLocalCourses()) {
          const code = String(localCourse.code || "").toUpperCase();
          if (knownIds.has(localCourse.id) || (code && knownCodes.has(code))) continue;
          courses.push(localCourse as Course);
          knownCodes.add(code);
        }
      } catch { /* file store optional */ }
      return NextResponse.json({ courses: await forStudent(bySemester(courses)) });
    } catch (err) {
      // Where the disk persists, the file store is a real fallback.
      if (!isEphemeralHost()) {
        const all = readLocalCourses();
        const courses = !programId ? all : all.filter((c) => c.program_id === programId || !c.program_id);
        return NextResponse.json({ courses: await forStudent(bySemester(courses)) });
      }
      // Serverless: no durable file exists, so an empty per-instance list would
      // read as "the courses were deleted". Fail loudly instead.
      return NextResponse.json(
        {
          error: `Could not load courses from the database: ${
            err instanceof Error ? err.message : "unknown error"
          }`,
        },
        { status: 503 }
      );
    }
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to fetch courses" },
      { status: 500 }
    );
  }
}

// POST — create a new course
export async function POST(request: NextRequest) {
  try {
    // Writes go through the service-role client, so the caller must be a real
    // admin — the course list is public to read, but not to change.
    const sessionAdmin = await getSessionAdmin(request);
    if (!sessionAdmin) {
      return NextResponse.json({ error: "Admin access required" }, { status: 403 });
    }
    // On a serverless host the file store is not durable, so a local-mode
    // request must not be routed to it — that is how deployed admin data
    // silently vanished.
    const local = request.headers.get("x-local-mode") === "true" && !isEphemeralHost();
    const body = await request.json();
    const { code, name, description, department, program_id, year, semester } = body;
    const term = semester === 1 || semester === 2 ? semester : null;

    // The code is optional: the catalogue has rows the Uhall timetables list
    // only by name, so an empty code is stored as null instead of rejected.
    const cleanCode = typeof code === "string" && code.trim() ? code.trim().toUpperCase() : null;
    if (!name || !name.trim()) {
      return NextResponse.json({ error: "Course name is required" }, { status: 400 });
    }

    const coursePayload = {
      code: cleanCode,
      name: name.trim(),
      description: description || null,
      department: department || null,
      program_id: program_id || null,
      year: year || null,
      semester: term,
    };

    if (local) {
      const courses = readLocalCourses();
      const newCourse: CourseRow = {
        id: `local-course-${Date.now()}`,
        ...coursePayload,
        created_by: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      courses.push(newCourse);
      writeLocalCourses(courses);
      const admin = await getSessionAdmin(request);
      await recordAdminAction(request, admin, "course.create", "course", newCourse.id, `Created course ${newCourse.code || newCourse.name}`);
      return NextResponse.json({ course: newCourse });
    }

    // Try Supabase first using admin client (bypasses RLS)
    let supabaseError: Error | null = null;
    try {
      const { createAdminClient } = await import("@/lib/supabase/server");
      const admin = await createAdminClient();
      if (admin) {
        // program_id is a uuid column: a locally-created program id (the file
        // store uses "local-program-…") would fail the whole insert. Keep the
        // course and drop the unresolvable link instead of losing the row.
        const isUuid = (v: unknown) =>
          typeof v === "string" &&
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
        const { data, error } = await admin
          .from("courses")
          .insert({
            code: coursePayload.code,
            name: coursePayload.name,
            description: coursePayload.description,
            department: coursePayload.department,
            program_id: isUuid(coursePayload.program_id) ? coursePayload.program_id : null,
            year: coursePayload.year,
            semester: coursePayload.semester,
          })
          .select()
          .single();
        if (error) throw error;
        const course = data as CourseRow;
        course.created_by = null;
        course.created_at = course.created_at || new Date().toISOString();
        course.updated_at = course.updated_at || new Date().toISOString();
        return NextResponse.json({ course });
      }
    } catch (err) {
      if (err instanceof Error) supabaseError = err;
      else if (err && typeof err === "object" && "message" in err) supabaseError = new Error(String(err.message));
      else supabaseError = new Error(JSON.stringify(err));
    }

    // On a serverless host the file fallback is not storage: the write lands in
    // a per-instance filesystem (or fails read-only) and is gone before the next
    // request — exactly how newly created courses disappeared after a refresh.
    // Report the real failure rather than a phantom success.
    if (isEphemeralHost()) {
      console.error("[courses.create] database write failed:", supabaseError?.message);
      return NextResponse.json(
        {
          error: "The course wasn't saved. Nothing was created — please try again in a moment.",
          code: "storage_unavailable",
        },
        { status: 507 }
      );
    }

    // Supabase failed — fall back to local file
    const courses = readLocalCourses();
    const newCourse: CourseRow = {
      id: `local-course-${Date.now()}`,
      ...coursePayload,
      created_by: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    courses.push(newCourse);
    // Local file write is best-effort; on read-only fs it silently fails.
    // Write it, then check by reading back — the check used to run without a
    // write, so this path could never succeed and every Supabase hiccup
    // dropped the course with a misleading "not writable" error.
    writeLocalCourses(courses);
    const checkPersisted = readLocalCourses().some((c) => c.id === newCourse.id);
    if (!checkPersisted) {
      return NextResponse.json(
        { error: `Failed to create course: ${supabaseError?.message || "unknown error"}. Local storage is also not writable.` },
        { status: 507 }
      );
    }
    const admin = await getSessionAdmin(request);
    await recordAdminAction(request, admin, "course.create", "course", newCourse.id, `Created course ${newCourse.code || newCourse.name}`);
    return NextResponse.json({ course: newCourse, fallback: true });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to create course" },
      { status: 500 }
    );
  }
}

// PATCH — update a course (code, name, program, year, etc.)
export async function PATCH(request: NextRequest) {
  try {
    // Same gate as create: only an admin may change the catalogue.
    const sessionAdmin = await getSessionAdmin(request);
    if (!sessionAdmin) {
      return NextResponse.json({ error: "Admin access required" }, { status: 403 });
    }
    // On a serverless host the file store is not durable, so a local-mode
    // request must not be routed to it — that is how deployed admin data
    // silently vanished.
    const local = request.headers.get("x-local-mode") === "true" && !isEphemeralHost();
    const body = await request.json();
    const id = body.id;
    if (!id) return NextResponse.json({ error: "ID required" }, { status: 400 });

    if (local) {
      const courses = readLocalCourses();
      const idx = courses.findIndex((c) => c.id === id);
      if (idx < 0) return NextResponse.json({ error: "Course not found" }, { status: 404 });
      const course = courses[idx];
      // An empty code clears it: code-less courses are valid rows.
      if (body.code !== undefined) {
        const next = String(body.code ?? "").trim();
        course.code = next ? next : null;
      }
      if (body.name) course.name = String(body.name).trim();
      if (body.description !== undefined) course.description = body.description || null;
      if (body.department !== undefined) course.department = body.department || null;
      if (body.program_id !== undefined) course.program_id = body.program_id || null;
      if (body.year !== undefined) course.year = body.year || null;
      if (body.semester !== undefined) {
        course.semester = body.semester === 1 || body.semester === 2 ? body.semester : null;
      }
      course.updated_at = new Date().toISOString();
      writeLocalCourses(courses);
      const admin = await getSessionAdmin(request);
      await recordAdminAction(request, admin, "course.update", "course", id, `Updated course ${course.code}`);
      return NextResponse.json({ course });
    }

    // Try Supabase first using admin client
    let supabaseError: Error | null = null;
    try {
      const { createAdminClient } = await import("@/lib/supabase/server");
      const admin = await createAdminClient();
      if (admin) {
        const updates: Record<string, unknown> = {};
        if (body.code !== undefined) {
          const next = String(body.code ?? "").trim();
          updates.code = next ? next.toUpperCase() : null;
        }
        if (body.name) updates.name = String(body.name).trim();
        if (body.description !== undefined) updates.description = body.description || null;
        if (body.department !== undefined) updates.department = body.department || null;
        if (body.program_id !== undefined) updates.program_id = body.program_id || null;
        if (body.year !== undefined) updates.year = body.year || null;
        if (body.semester !== undefined) {
          updates.semester = body.semester === 1 || body.semester === 2 ? body.semester : null;
        }
        if (Object.keys(updates).length > 0) {
          const { error } = await admin.from("courses").update(updates).eq("id", id);
          if (error) throw error;
        }
        const { data } = await admin.from("courses").select("*").eq("id", id).single();
        return NextResponse.json({ course: data });
      }
    } catch (err) {
      if (err instanceof Error) supabaseError = err;
      else if (err && typeof err === "object" && "message" in err) supabaseError = new Error(String(err.message));
      else supabaseError = new Error(JSON.stringify(err));
    }

    // Same rule as create: a per-instance file is not a place to store an edit.
    if (isEphemeralHost()) {
      return NextResponse.json(
        {
          error: `Could not update the course: ${
            supabaseError?.message || "the database is not configured on this deployment"
          }`,
        },
        { status: 507 }
      );
    }

    // Supabase failed — fall back to local file
    const courses = readLocalCourses();
    const idx = courses.findIndex((c) => c.id === id);
    if (idx < 0) return NextResponse.json({ error: "Course not found" }, { status: 404 });
    const course = courses[idx];
    if (body.code) course.code = String(body.code).trim();
    if (body.name) course.name = String(body.name).trim();
    if (body.description !== undefined) course.description = body.description || null;
    if (body.department !== undefined) course.department = body.department || null;
    if (body.program_id !== undefined) course.program_id = body.program_id || null;
    if (body.year !== undefined) course.year = body.year || null;
    if (body.semester !== undefined) {
      course.semester = body.semester === 1 || body.semester === 2 ? body.semester : null;
    }
    course.updated_at = new Date().toISOString();
    writeLocalCourses(courses);
    const admin = await getSessionAdmin(request);
    await recordAdminAction(request, admin, "course.update", "course", id, `Updated course ${course.code}`);
    return NextResponse.json({ course, fallback: true });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to update course" },
      { status: 500 }
    );
  }
}

// DELETE — remove a course
export async function DELETE(request: NextRequest) {
  try {
    // Same gate as create: only an admin may delete from the catalogue.
    const sessionAdmin = await getSessionAdmin(request);
    if (!sessionAdmin) {
      return NextResponse.json({ error: "Admin access required" }, { status: 403 });
    }
    // On a serverless host the file store is not durable, so a local-mode
    // request must not be routed to it — that is how deployed admin data
    // silently vanished.
    const local = request.headers.get("x-local-mode") === "true" && !isEphemeralHost();
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) return NextResponse.json({ error: "ID required" }, { status: 400 });

    // A course can come from either store: GET merges Supabase with the file
    // store, so deleting from only one left the other copy to reappear.
    let removedFromSupabase = false;
    let supabaseError: Error | null = null;
    if (!local) {
      try {
        const { createAdminClient } = await import("@/lib/supabase/server");
        const admin = await createAdminClient();
        if (admin) {
          const { data, error } = await admin
            .from("courses")
            .delete()
            .eq("id", id)
            .select("id");
          if (error) supabaseError = new Error(error.message);
          else removedFromSupabase = (data?.length || 0) > 0;
        }
      } catch (err) {
        supabaseError = err instanceof Error ? err : new Error(String(err));
      }
    }

    const courses = readLocalCourses();
    const target = courses.find((c) => c.id === id);
    const remaining = courses.filter((c) => c.id !== id);
    const removedFromFile = remaining.length !== courses.length;
    if (removedFromFile) writeLocalCourses(remaining);

    if (!removedFromSupabase && !removedFromFile) {
      return NextResponse.json(
        {
          error: supabaseError
            ? `Course not found (${supabaseError.message})`
            : "Course not found",
        },
        { status: 404 }
      );
    }

    const admin = await getSessionAdmin(request);
    await recordAdminAction(request, admin, "course.delete", "course", id, `Deleted course ${target?.code || id}`);
    return NextResponse.json({ success: true, fallback: removedFromFile && !removedFromSupabase });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to delete course" },
      { status: 500 }
    );
  }
}
