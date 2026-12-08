import type { Course } from "./types";

/**
 * The course rows that are "the same course" for other classes.
 *
 * A shared course is stored once per class, each under its own code — General
 * Psychology is CE 251 for Computer Science, CH 251 for Chemistry, CY 251 for
 * Cyber Security, and so on. Saving a quiz to only the row that was picked is
 * why a quiz meant for CH showed up on CE's list and nowhere else: the other
 * classes own a different row for the same course.
 *
 * Matching is by name with the year and semester they are taught in, because
 * that is what makes two rows the same course rather than two different ones
 * that happen to share a title. A missing year or semester on either side is
 * treated as "not stated" and does not exclude a row.
 */

/** Case, spacing and punctuation are not part of a course's identity. */
export function courseKey(name: string | null | undefined): string {
  return String(name || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function sameTerm(a: Course, b: Course): boolean {
  if (a.year != null && b.year != null && a.year !== b.year) return false;
  if (a.semester != null && b.semester != null && a.semester !== b.semester) return false;
  return true;
}

/**
 * Every class's row for this course, including the one passed in. Returns just
 * that id when the course is unknown, so a save never silently does nothing.
 */
export function siblingCourseIds(course: Course | null | undefined, courses: Course[]): string[] {
  if (!course) return [];
  const key = courseKey(course.name);
  const ids = new Set<string>([course.id]);
  for (const other of courses) {
    if (other.id === course.id) continue;
    if (courseKey(other.name) !== key) continue;
    if (!sameTerm(course, other)) continue;
    ids.add(other.id);
  }
  return [...ids];
}

/** Look a course up by id across a mixed (Supabase + file) list. */
export function findCourse(courses: Course[], id: string): Course | null {
  return courses.find((c) => c.id === id) ?? null;
}
