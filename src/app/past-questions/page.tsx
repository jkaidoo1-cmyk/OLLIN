import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BookOpen } from "lucide-react";
import { PublicShell } from "@/components/PublicShell";
import { SITE_URL } from "@/lib/site";
import {
  getPastQuestionsIndex,
  INDEX_TOP_COURSES,
  MIN_QUESTIONS,
  type CourseSummary,
} from "@/lib/past-questions";

// Render on request: the list follows live data and the build needs no database.
export const dynamic = "force-dynamic";

const TITLE = "Free Past Questions and Answers by Course";
const DESCRIPTION =
  "Browse free past questions and answers for university courses. Pick your programme or course and practice with OLLIN.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/past-questions" },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: `${SITE_URL}/past-questions`,
    type: "website",
  },
};

const fmt = (value: number) => value.toLocaleString("en-US");

function courseLabel(course: CourseSummary): string {
  return course.code ? `${course.code} ${course.name}` : course.name;
}

export default async function PastQuestionsPage() {
  const { programs, courses } = await getPastQuestionsIndex();
  const topCourses = courses.slice(0, INDEX_TOP_COURSES);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_URL}/` },
      { "@type": "ListItem", position: 2, name: "Past questions", item: `${SITE_URL}/past-questions` },
    ],
  };

  return (
    <PublicShell>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />

      <div className="landing-hero">
        <div>
          <h1 className="greeting">Free past questions and answers</h1>
          <p className="greeting-sub">
            Choose your programme or your course. Each page shows the quiz sets on
            OLLIN for that course and a few sample questions. Sign in to take a quiz
            and see your score.
          </p>
        </div>
      </div>

      {programs.length === 0 && courses.length === 0 ? (
        <p className="mt-6 text-sm text-[var(--ink-muted)]">
          Past questions are not published yet. Check back soon.
        </p>
      ) : null}

      {topCourses.length > 0 ? (
        <section className="mt-7">
          <div className="section-head">
            <h2>Popular courses</h2>
          </div>
          <div className="list-card">
            {topCourses.map((course) => (
              <Link
                key={course.slug}
                href={`/past-questions/${course.slug}`}
                className="list-row flex items-center gap-3 px-4 py-3.5 no-underline hover:bg-[#fafafa] transition-colors"
              >
                <span className="tile-icon shrink-0">
                  <BookOpen className="w-5 h-5" />
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-bold text-[var(--ink)]">
                    {courseLabel(course)}
                  </span>
                  <span className="block text-xs text-[var(--ink-muted)] mt-0.5">
                    {`${fmt(course.quizCount)} quiz sets · ${fmt(course.questionCount)} questions`}
                  </span>
                </span>
                <ArrowRight className="w-4 h-4 shrink-0 text-[var(--ink-faint)]" />
              </Link>
            ))}
          </div>
          {courses.length > topCourses.length ? (
            <p className="mt-3 text-xs text-[var(--ink-muted)]">
              {fmt(courses.length)} courses have free past questions. Pick a programme
              below to see all its courses.
            </p>
          ) : null}
        </section>
      ) : null}

      {programs.length > 0 ? (
        <section className="mt-7">
          <div className="section-head">
            <h2>Browse by programme</h2>
          </div>
          <div className="list-card">
            {programs.map((program) => (
              <Link
                key={program.slug}
                href={`/past-questions/program/${program.slug}`}
                className="list-row flex items-center gap-3 px-4 py-3.5 no-underline hover:bg-[#fafafa] transition-colors"
              >
                <span className="tile-icon shrink-0">
                  <BookOpen className="w-5 h-5" />
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-bold text-[var(--ink)]">
                    {program.name}
                  </span>
                  <span className="block text-xs text-[var(--ink-muted)] mt-0.5">
                    {`${fmt(program.courses.length)} courses · ${fmt(program.questionCount)} questions`}
                  </span>
                </span>
                <ArrowRight className="w-4 h-4 shrink-0 text-[var(--ink-faint)]" />
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      <section className="mt-7">
        <div className="section-head">
          <h2>How it works</h2>
        </div>
        <div className="list-card landing-steps">
          {[
            { num: "01", title: "Pick a course", desc: "Open the page for your course or programme." },
            { num: "02", title: "Sign in", desc: "Log in or create a free account to start a quiz." },
            { num: "03", title: "Take the quiz", desc: `Each public course has at least ${MIN_QUESTIONS} questions. Your score shows when you finish.` },
          ].map((item) => (
            <div key={item.num} className="list-row">
              <span className="tile-icon">
                <BookOpen className="w-5 h-5" />
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-bold text-[var(--ink)]">{item.title}</span>
                <span className="block text-xs text-[var(--ink-muted)] mt-0.5">{item.desc}</span>
              </span>
              <span className="list-num text-[11px] font-bold text-[var(--ink-faint)]">{item.num}</span>
            </div>
          ))}
        </div>
      </section>
    </PublicShell>
  );
}
