/**
 * Course question-setting guides.
 *
 * Each guide comes from a review of the saved past-paper bank in the app
 * (653 papers, 14,112 questions). Only courses with at least three saved
 * papers have their own guide, and every number in a guide is measured from
 * that course's papers: typical paper size, the share of each question type,
 * the marks those items carry, and the task shapes and wording they use.
 *
 * Lookup is by course name first (course ids differ between stores), then by
 * course code. When a course is given but has no guide of its own, the
 * general guide from the whole bank is used. When no course is given, no
 * guide is attached.
 */

import { COURSE_GUIDE_DATA, type CourseGuideData } from "./course-guide-data";

export interface CourseGuide {
  name: string;
  code?: string;
  guide: string;
}

/** General shape of the standard paper, measured over the whole saved bank. */
const GENERAL_GUIDE = [
  "Standard paper shape across the saved bank (653 papers, 14,112 questions): about 20-25 questions per paper.",
  "Most marks are 1-mark multiple choice (about 80% of all items). Short answers carry 1-2 marks (about 13%), true/false items 1 mark, and theory items 10 marks (about 7%). Many papers add one or two 10-mark theory items to the objective section.",
  "Multiple choice: one clear stem with 4 options of similar length. Stems often have a blank to complete, a short calculation, or a true/false-style statement (\"... T or F\"). Options are values with units, terms, names or short phrases.",
  "Short answer: one-line definitions, fill-in-the-blank terms, lists with a stated count (\"state three...\"), or a one-step calculation with units. Answer with the exact expected term or value.",
  "Theory: a written task with parts (a), (b) or (i), (ii). Command words are define, state, list, explain, describe, differentiate, sketch, derive, solve, calculate. The answer is a model answer of a few sentences or a worked solution with steps; marks are stated per part.",
  "Wording: use the command words and subject terms that appear in the saved papers; keep the stem a complete sentence and keep the material as the only source of facts and figures.",
].join("\n");

function formatGuide(d: CourseGuideData): string {
  const lines = [`Paper shape (measured from this course's saved papers): ${d.profile}`];
  if (d.mc) lines.push(`Multiple choice: ${d.mc}`);
  if (d.sa) lines.push(`Short answer: ${d.sa}`);
  if (d.tf) lines.push(`True/false: ${d.tf}`);
  if (d.theory) lines.push(`Theory: ${d.theory}`);
  lines.push(`Content and wording: ${d.focus}`);
  lines.push(
    "Apply the parts that fit the question types the user asked for. The uploaded material is still the only source of facts and figures."
  );
  return lines.join("\n");
}

const GUIDES: CourseGuide[] = COURSE_GUIDE_DATA.map((d) => ({
  name: d.name,
  code: d.code,
  guide: formatGuide(d),
}));

function norm(value: string): string {
  return value
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const BY_NAME = new Map(GUIDES.map((g) => [norm(g.name), g]));
const BY_CODE = new Map(
  GUIDES.filter((g) => g.code).map((g) => [norm(g.code as string), g])
);

/**
 * Guide text for a course, or null when no course is given. A course with no
 * guide of its own gets the general guide from the whole saved bank.
 */
export function getCourseGuide(
  courseName?: string | null,
  courseCode?: string | null
): string | null {
  if (courseName) {
    const byName = BY_NAME.get(norm(String(courseName).slice(0, 120)));
    if (byName) return byName.guide;
  }
  if (courseCode) {
    const byCode = BY_CODE.get(norm(String(courseCode).slice(0, 40)));
    if (byCode) return byCode.guide;
  }
  if (courseName || courseCode) return GENERAL_GUIDE;
  return null;
}

/** Exposed for tests and route wiring: the course names that have a guide. */
export const COURSE_GUIDE_NAMES = GUIDES.map((g) => g.name);
