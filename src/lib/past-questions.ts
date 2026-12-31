/**
 * Public "past questions" pages: data layer.
 *
 * Public pages show course names, quiz titles, counts and a few sample
 * questions WITHOUT answers. The select lists and return types here never
 * include correct_answer, answer_key or explanation, so the answers cannot
 * leak into the page HTML by mistake.
 *
 * Data source: Supabase when it is configured (the live site), the
 * .ollin-*.json file store when the site runs in file mode (VPS).
 */
import { readFileSync, existsSync } from "fs";
import { join } from "path";
import { isEphemeralHost } from "./server-host";

/** A course page needs at least this many questions before it is public. */
export const MIN_QUESTIONS = 20;

/** How many sample questions a course page shows (never with answers). */
export const SAMPLE_COUNT = 4;

/** How many course links the index page lists directly. */
export const INDEX_TOP_COURSES = 24;

export interface PublicQuestion {
  text: string;
  type: "multiple_choice" | "true_false";
  /** Answer choices only. There is no answer field here by design. */
  options: string[];
}

export interface PublicQuizSet {
  title: string;
  questionCount: number;
}

export interface CourseSummary {
  slug: string;
  name: string;
  /** Main course code, when the course has one. */
  code: string | null;
  /** Other codes the same course carries in other programmes. */
  extraCodes: string[];
  programCodes: string[];
  quizCount: number;
  questionCount: number;
}

export interface CourseDetail extends CourseSummary {
  sets: PublicQuizSet[];
  samples: PublicQuestion[];
}

export interface ProgramSummary {
  code: string;
  slug: string;
  name: string;
  department: string | null;
  courses: CourseSummary[];
  quizCount: number;
  questionCount: number;
}

export interface PastQuestionsIndex {
  programs: ProgramSummary[];
  /** Every public course, best first. */
  courses: CourseSummary[];
}

// ─── Raw rows (only the fields the public pages need) ───────────────────────

interface RawProgram {
  id: string;
  code: string | null;
  name: string;
  department?: string | null;
}

interface RawCourse {
  id: string;
  code: string | null;
  name: string | null;
  program_id: string | null;
}

interface RawQuiz {
  id: string;
  title: string | null;
  course_id: string | null;
  status: string | null;
}

interface RawLink {
  quiz_id: string;
  course_id: string;
}

interface RawQuestion {
  quiz_id: string;
  question_text: string | null;
  question_type: string | null;
  options: unknown;
  order_index?: number | null;
}

interface RawQuestionCount {
  quiz_id: string;
}

// ─── Storage selection ──────────────────────────────────────────────────────

/** True when this server should read the .ollin-*.json file store. */
function useFileStore(): boolean {
  if (isEphemeralHost()) return false;
  if (process.env.NEXT_PUBLIC_OLLIN_LOCAL_MODE === "1") return true;
  return !process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY;
}

function readJsonFile<T>(name: string): T[] {
  const path = join(/*turbopackIgnore: true*/ process.cwd(), name);
  if (!existsSync(path)) return [];
  try {
    const parsed = JSON.parse(readFileSync(path, "utf-8"));
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

interface SbQuery {
  order(column: string, options?: { ascending?: boolean }): SbQuery;
  in(column: string, values: string[]): SbQuery;
  range(from: number, to: number): PromiseLike<{ data: Record<string, unknown>[] | null; error: unknown }>;
}

interface SbClient {
  from(table: string): { select(columns: string): SbQuery };
}

async function getSupabase(): Promise<SbClient | null> {
  try {
    const { createAdminClient } = await import("@/lib/supabase/server");
    const client = await createAdminClient();
    return (client as unknown as SbClient) || null;
  } catch {
    return null;
  }
}

/** Read every page of a Supabase select (the API returns at most 1000 rows). */
async function sbAll(
  client: SbClient,
  table: string,
  columns: string,
  orderBy: string[]
): Promise<Record<string, unknown>[]> {
  const rows: Record<string, unknown>[] = [];
  const PAGE = 1000;
  for (let from = 0; ; from += PAGE) {
    let query = client.from(table).select(columns);
    for (const column of orderBy) query = query.order(column, { ascending: true });
    const { data, error } = await query.range(from, from + PAGE - 1);
    if (error) break;
    rows.push(...(data || []));
    if (!data || data.length < PAGE) break;
  }
  return rows;
}

// ─── Grouping ───────────────────────────────────────────────────────────────

export function slugify(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function programSlug(program: { code: string | null; name: string }): string {
  const code = (program.code || "").trim();
  return slugify(code || program.name);
}

interface Group {
  slug: string;
  name: string;
  codes: Map<string, number>;
  programIds: Set<string>;
  quizIds: Set<string>;
  quizCount: number;
  questionCount: number;
}

interface Catalog {
  groups: Group[];
  groupBySlug: Map<string, Group>;
  quizTitles: Map<string, string>;
  questionCountByQuiz: Map<string, number>;
  programs: ProgramSummary[];
  courses: CourseSummary[];
}

function emptyCatalog(): Catalog {
  return {
    groups: [],
    groupBySlug: new Map(),
    quizTitles: new Map(),
    questionCountByQuiz: new Map(),
    programs: [],
    courses: [],
  };
}

function buildCatalog(input: {
  programs: RawProgram[];
  courses: RawCourse[];
  quizzes: RawQuiz[];
  links: RawLink[];
  questionCounts: RawQuestionCount[];
}): Catalog {
  const questionCountByQuiz = new Map<string, number>();
  for (const row of input.questionCounts) {
    if (!row || !row.quiz_id) continue;
    questionCountByQuiz.set(row.quiz_id, (questionCountByQuiz.get(row.quiz_id) || 0) + 1);
  }

  // Only published quizzes that really have questions are public.
  const quizTitles = new Map<string, string>();
  const quizCourse = new Map<string, string | null>();
  for (const quiz of input.quizzes) {
    if (!quiz || !quiz.id) continue;
    if (quiz.status !== "published") continue;
    if (!questionCountByQuiz.get(quiz.id)) continue;
    quizTitles.set(quiz.id, String(quiz.title || "Past questions").trim() || "Past questions");
    quizCourse.set(quiz.id, quiz.course_id ?? null);
  }

  const courseById = new Map<string, RawCourse>();
  for (const course of input.courses) {
    if (course && course.id) courseById.set(course.id, course);
  }

  const groups = new Map<string, Group>();
  const groupForCourse = (course: RawCourse): Group | null => {
    const name = String(course.name || "").trim();
    const slug = slugify(name);
    if (!slug) return null;
    let group = groups.get(slug);
    if (!group) {
      group = {
        slug,
        name,
        codes: new Map(),
        programIds: new Set(),
        quizIds: new Set(),
        quizCount: 0,
        questionCount: 0,
      };
      groups.set(slug, group);
    }
    if (course.program_id) group.programIds.add(course.program_id);
    const code = String(course.code || "").trim().toUpperCase();
    if (code) group.codes.set(code, (group.codes.get(code) || 0) + 1);
    return group;
  };

  // Register every course first, so a course with no quiz keeps its name data
  // (a quiz may still point at it through quizzes.course_id).
  for (const course of input.courses) groupForCourse(course);

  const attach = (quizId: string, courseId: string | null | undefined) => {
    if (!quizId || !courseId) return;
    if (!quizTitles.has(quizId)) return;
    const course = courseById.get(courseId);
    if (!course) return;
    const group = groupForCourse(course);
    if (group) group.quizIds.add(quizId);
  };

  // A quiz belongs to a course when an admin saved it there, or when the quiz
  // itself carries the course id.
  for (const link of input.links) attach(link?.quiz_id, link?.course_id);
  for (const [quizId, courseId] of quizCourse) attach(quizId, courseId);

  // Count questions per group (each quiz once, even when many rows link it).
  for (const group of groups.values()) {
    let total = 0;
    for (const quizId of group.quizIds) total += questionCountByQuiz.get(quizId) || 0;
    group.quizCount = group.quizIds.size;
    group.questionCount = total;
  }

  // Public courses: enough questions to be a useful page.
  const publicGroups = [...groups.values()].filter((g) => g.questionCount >= MIN_QUESTIONS);

  const programById = new Map<string, RawProgram>();
  for (const program of input.programs) {
    if (program && program.id) programById.set(program.id, program);
  }

  const toSummary = (group: Group): CourseSummary => {
    const codes = [...group.codes.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([code]) => code);
    const programCodes = [...group.programIds]
      .map((id) => programById.get(id))
      .filter((p): p is RawProgram => Boolean(p))
      .map((p) => programSlug(p))
      .sort();
    return {
      slug: group.slug,
      name: group.name,
      code: codes[0] || null,
      extraCodes: codes.slice(1),
      programCodes,
      quizCount: group.quizCount,
      questionCount: group.questionCount,
    };
  };

  const courses = publicGroups
    .map(toSummary)
    .sort((a, b) => b.questionCount - a.questionCount || a.name.localeCompare(b.name));

  // Program pages: only courses this programme offers.
  const programMap = new Map<string, ProgramSummary>();
  for (const program of input.programs) {
    if (!program || !program.id) continue;
    const slug = programSlug(program);
    if (!slug || programMap.has(slug)) continue;
    programMap.set(slug, {
      code: String(program.code || "").trim(),
      slug,
      name: String(program.name || "").trim(),
      department: program.department || null,
      courses: [],
      quizCount: 0,
      questionCount: 0,
    });
  }
  const seenCourseInProgram = new Set<string>();
  for (const group of publicGroups) {
    const summary = courses.find((c) => c.slug === group.slug);
    if (!summary) continue;
    for (const programId of group.programIds) {
      const raw = programById.get(programId);
      if (!raw) continue;
      const program = programMap.get(programSlug(raw));
      if (!program) continue;
      const key = `${program.slug}:${summary.slug}`;
      if (seenCourseInProgram.has(key)) continue;
      seenCourseInProgram.add(key);
      program.courses.push(summary);
      program.quizCount += summary.quizCount;
      program.questionCount += summary.questionCount;
    }
  }
  const programs = [...programMap.values()]
    .filter((p) => p.courses.length > 0)
    .map((p) => ({
      ...p,
      courses: [...p.courses].sort(
        (a, b) => b.questionCount - a.questionCount || a.name.localeCompare(b.name)
      ),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const groupBySlug = new Map<string, Group>();
  for (const group of publicGroups) groupBySlug.set(group.slug, group);

  return { groups: publicGroups, groupBySlug, quizTitles, questionCountByQuiz, programs, courses };
}

// ─── Loaders ────────────────────────────────────────────────────────────────

async function loadCatalog(): Promise<Catalog> {
  if (useFileStore()) {
    return buildCatalog({
      programs: readJsonFile<RawProgram>(".ollin-programs.json"),
      courses: readJsonFile<RawCourse>(".ollin-courses.json"),
      quizzes: readJsonFile<RawQuiz>(".ollin-quizzes.json"),
      links: readJsonFile<RawLink>(".ollin-saved-quizzes.json"),
      questionCounts: readJsonFile<RawQuestionCount>(".ollin-questions.json"),
    });
  }

  const client = await getSupabase();
  if (!client) return emptyCatalog();

  const [programs, courses, quizzes, links, questionCounts] = await Promise.all([
    sbAll(client, "programs", "id,code,name,department", ["id"]),
    sbAll(client, "courses", "id,code,name,program_id", ["id"]),
    sbAll(client, "quizzes", "id,title,course_id,status", ["id"]),
    sbAll(client, "saved_quizzes", "quiz_id,course_id", ["quiz_id", "course_id"]),
    sbAll(client, "questions", "quiz_id", ["quiz_id"]),
  ]);

  return buildCatalog({
    programs: programs as unknown as RawProgram[],
    courses: courses as unknown as RawCourse[],
    quizzes: quizzes as unknown as RawQuiz[],
    links: links as unknown as RawLink[],
    questionCounts: questionCounts as unknown as RawQuestionCount[],
  });
}

// In Supabase mode the catalogue is built from a few thousand rows, so keep it
// in memory for a short time. File mode reads small local files and is not
// cached, so an admin change shows at once.
const CACHE_TTL_MS = 10 * 60 * 1000;
let catalogCache: { at: number; data: Promise<Catalog> } | null = null;

function getCatalog(): Promise<Catalog> {
  if (useFileStore()) return loadCatalog().catch(() => emptyCatalog());
  const now = Date.now();
  if (catalogCache && now - catalogCache.at < CACHE_TTL_MS) return catalogCache.data;
  const data = loadCatalog().catch(() => emptyCatalog());
  catalogCache = { at: now, data };
  return data;
}

export async function getPastQuestionsIndex(): Promise<PastQuestionsIndex> {
  const catalog = await getCatalog();
  return { programs: catalog.programs, courses: catalog.courses };
}

export async function getProgramPage(slug: string): Promise<ProgramSummary | null> {
  const catalog = await getCatalog();
  return catalog.programs.find((p) => p.slug === slug) || null;
}

/** Read sample questions for the given quizzes. Safe fields only. */
async function loadQuestionsForQuizzes(quizIds: string[]): Promise<RawQuestion[]> {
  if (quizIds.length === 0) return [];
  if (useFileStore()) {
    const wanted = new Set(quizIds);
    return readJsonFile<RawQuestion>(".ollin-questions.json")
      .filter((q) => q && wanted.has(q.quiz_id))
      .map((q) => ({
        quiz_id: q.quiz_id,
        question_text: q.question_text,
        question_type: q.question_type,
        options: q.options,
        order_index: q.order_index ?? 0,
      }));
  }

  const client = await getSupabase();
  if (!client) return [];

  const rows: Record<string, unknown>[] = [];
  const PAGE = 1000;
  try {
    for (let from = 0; ; from += PAGE) {
      // No answer columns are selected: they never leave the database here.
      const { data, error } = await client
        .from("questions")
        .select("id,quiz_id,question_text,question_type,options,order_index")
        .in("quiz_id", quizIds)
        .order("id", { ascending: true })
        .range(from, from + PAGE - 1);
      if (error) break;
      rows.push(...(data || []));
      if (!data || data.length < PAGE) break;
    }
  } catch {
    /* return what we have */
  }
  return rows as unknown as RawQuestion[];
}

function toPublicQuestion(row: RawQuestion): PublicQuestion | null {
  if (!row) return null;
  const text = String(row.question_text || "").trim();
  if (!text || text.length > 500) return null;
  const type = String(row.question_type || "");
  if (type === "true_false") {
    return { text, type: "true_false", options: ["True", "False"] };
  }
  if (type !== "multiple_choice") return null;
  const rawOptions = Array.isArray(row.options) ? row.options : [];
  const options = rawOptions
    .map((value) => String(value ?? "").trim())
    .filter((value) => value.length > 0);
  if (options.length < 2) return null;
  return { text, type: "multiple_choice", options: options.slice(0, 8) };
}

function pickSamples(quizIds: string[], rows: RawQuestion[]): PublicQuestion[] {
  const byQuiz = new Map<string, RawQuestion[]>();
  for (const row of rows) {
    if (!row || !row.quiz_id) continue;
    const list = byQuiz.get(row.quiz_id) || [];
    list.push(row);
    byQuiz.set(row.quiz_id, list);
  }
  const samples: PublicQuestion[] = [];
  const seenText = new Set<string>();
  for (const quizId of quizIds) {
    if (samples.length >= SAMPLE_COUNT) break;
    const list = (byQuiz.get(quizId) || [])
      .slice()
      .sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0));
    for (const row of list) {
      const sample = toPublicQuestion(row);
      if (!sample) continue;
      const key = sample.text.toLowerCase();
      if (seenText.has(key)) continue;
      seenText.add(key);
      samples.push(sample);
      break;
    }
  }
  return samples;
}

/** Course counts and names only (no question rows): used for page metadata. */
export async function getCourseSummary(slug: string): Promise<CourseSummary | null> {
  const catalog = await getCatalog();
  return catalog.courses.find((c) => c.slug === slug) || null;
}

export async function getCoursePage(slug: string): Promise<CourseDetail | null> {
  const catalog = await getCatalog();
  const group = catalog.groupBySlug.get(slug);
  if (!group) return null;
  const summary = catalog.courses.find((c) => c.slug === slug);
  if (!summary) return null;

  const sets: PublicQuizSet[] = [...group.quizIds]
    .map((quizId) => ({
      title: catalog.quizTitles.get(quizId) || "Past questions",
      questionCount: catalog.questionCountByQuiz.get(quizId) || 0,
    }))
    .filter((set) => set.questionCount > 0)
    .sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: "base" }));

  // Sample from different quiz sets, so the page is not all from one paper.
  const orderedQuizIds = [...group.quizIds].sort((a, b) =>
    (catalog.quizTitles.get(a) || "").localeCompare(catalog.quizTitles.get(b) || "", undefined, {
      numeric: true,
      sensitivity: "base",
    })
  );
  const rows = await loadQuestionsForQuizzes(orderedQuizIds);
  const samples = pickSamples(orderedQuizIds, rows);

  return { ...summary, sets, samples };
}
