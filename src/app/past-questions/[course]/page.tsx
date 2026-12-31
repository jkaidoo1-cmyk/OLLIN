import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BookOpen, ClipboardList } from "lucide-react";
import { PublicShell } from "@/components/PublicShell";
import { SITE_URL } from "@/lib/site";
import {
  getCoursePage,
  getCourseSummary,
  getPastQuestionsIndex,
  type PublicQuestion,
} from "@/lib/past-questions";

// Render on request: the page follows live data and the build needs no database.
export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ course: string }>;
}

const fmt = (value: number) => value.toLocaleString("en-US");

function courseHeading(code: string | null, name: string): string {
  return code ? `${code} ${name}` : name;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { course: raw } = await params;
  const course = await getCourseSummary(decodeURIComponent(raw).toLowerCase());
  if (!course) return { title: "Course not found", robots: { index: false, follow: true } };
  const heading = courseHeading(course.code, course.name);
  const title = `${heading} Past Questions and Answers`;
  const description = `Practice free ${heading} past questions and answers. ${fmt(course.quizCount)} quiz sets with ${fmt(course.questionCount)} questions on OLLIN.`;
  return {
    title,
    description,
    alternates: { canonical: `/past-questions/${course.slug}` },
    openGraph: {
      title,
      description,
      url: `${SITE_URL}/past-questions/${course.slug}`,
      type: "website",
    },
  };
}

function SampleCard({ question, index }: { question: PublicQuestion; index: number }) {
  return (
    <li className="list-row items-start gap-3 px-4 py-3.5">
      <span className="list-num text-[11px] font-bold text-[var(--ink-faint)] mt-0.5">
        {String(index + 1).padStart(2, "0")}
      </span>
      <span className="flex-1 min-w-0">
        <span className="block text-sm font-semibold text-[var(--ink)]">{question.text}</span>
        <span className="mt-2 block text-xs text-[var(--ink-muted)]">
          {question.options.map((option, optionIndex) => (
            <span key={optionIndex} className="mr-4 inline-block">
              {`${String.fromCharCode(65 + optionIndex)}. ${option}`}
            </span>
          ))}
        </span>
      </span>
    </li>
  );
}

export default async function CoursePastQuestionsPage({ params }: Props) {
  const { course: raw } = await params;
  const slug = decodeURIComponent(raw).toLowerCase();
  // "program" is the folder for programme pages, never a course slug.
  if (slug === "program") notFound();
  const course = await getCoursePage(slug);
  if (!course) notFound();

  const { programs } = await getPastQuestionsIndex();
  const programmeLinks = programs.filter((p) => course.programCodes.includes(p.slug));
  const heading = courseHeading(course.code, course.name);
  const pageUrl = `${SITE_URL}/past-questions/${course.slug}`;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_URL}/` },
      { "@type": "ListItem", position: 2, name: "Past questions", item: `${SITE_URL}/past-questions` },
      { "@type": "ListItem", position: 3, name: heading, item: pageUrl },
    ],
  };

  return (
    <PublicShell>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />

      <nav aria-label="Breadcrumb" className="text-xs text-[var(--ink-muted)]">
        <Link href="/" className="hover:text-[var(--ink)] no-underline">Home</Link>
        {" / "}
        <Link href="/past-questions" className="hover:text-[var(--ink)] no-underline">Past questions</Link>
        {" / "}
        <span className="text-[var(--ink)]">{heading}</span>
      </nav>

      <div className="landing-hero mt-3">
        <div>
          <h1 className="greeting">{`${heading} past questions and answers`}</h1>
          <p className="greeting-sub">
            {`${fmt(course.quizCount)} quiz sets with ${fmt(course.questionCount)} questions for ${course.name}. Sign in to take a quiz. Your score shows when you finish.`}
          </p>
          <p className="mt-4 flex flex-wrap items-center gap-3">
            <Link href="/login" className="btn-primary text-sm no-underline">
              Start free practice
            </Link>
            <Link href="/join" className="text-sm no-underline hover:underline">
              Join a quiz with a code
            </Link>
          </p>
        </div>
      </div>

      {course.samples.length > 0 ? (
        <section className="mt-7">
          <div className="section-head">
            <h2>{`Sample ${course.name} questions`}</h2>
          </div>
          <ol className="list-card">
            {course.samples.map((question, index) => (
              <SampleCard key={index} question={question} index={index} />
            ))}
          </ol>
          <p className="mt-3 text-xs text-[var(--ink-muted)]">
            Answers are not shown here. Sign in to take a quiz and see your score.
          </p>
        </section>
      ) : null}

      <section className="mt-7">
        <div className="section-head">
          <h2>{`Quiz sets in ${course.name}`}</h2>
        </div>
        <div className="list-card">
          {course.sets.map((set, index) => (
            <div key={index} className="list-row flex items-center gap-3 px-4 py-3.5">
              <span className="tile-icon shrink-0">
                <ClipboardList className="w-5 h-5" />
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-bold text-[var(--ink)]">{set.title}</span>
                <span className="block text-xs text-[var(--ink-muted)] mt-0.5">
                  {`${fmt(set.questionCount)} questions`}
                </span>
              </span>
            </div>
          ))}
        </div>
      </section>

      {programmeLinks.length > 0 || course.extraCodes.length > 0 ? (
        <section className="mt-7">
          <div className="section-head">
            <h2>Course details</h2>
          </div>
          <div className="list-card px-4 py-3.5 text-sm text-[var(--ink-muted)]">
            {programmeLinks.length > 0 ? (
              <p>
                <BookOpen className="mr-1.5 inline w-4 h-4 align-text-bottom" />
                Offered in{" "}
                {programmeLinks.map((program, index) => (
                  <span key={program.slug}>
                    {index > 0 ? ", " : ""}
                    <Link
                      href={`/past-questions/program/${program.slug}`}
                      className="text-[var(--ink)] hover:underline no-underline"
                    >
                      {program.name}
                    </Link>
                  </span>
                ))}
                .
              </p>
            ) : null}
            {course.extraCodes.length > 0 ? (
              <p className={programmeLinks.length > 0 ? "mt-1.5" : ""}>
                Also listed as: {course.extraCodes.join(", ")}.
              </p>
            ) : null}
          </div>
        </section>
      ) : null}

      <p className="mt-6 text-sm">
        <Link href="/past-questions" className="no-underline hover:underline">
          ← See all courses with free past questions
        </Link>
      </p>
    </PublicShell>
  );
}
