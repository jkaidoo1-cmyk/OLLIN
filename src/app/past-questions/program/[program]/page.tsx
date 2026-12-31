import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, BookOpen } from "lucide-react";
import { PublicShell } from "@/components/PublicShell";
import { SITE_URL } from "@/lib/site";
import { getProgramPage } from "@/lib/past-questions";

export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ program: string }>;
}

const fmt = (value: number) => value.toLocaleString("en-US");

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { program: raw } = await params;
  const program = await getProgramPage(decodeURIComponent(raw).toLowerCase());
  if (!program) return { title: "Programme not found", robots: { index: false, follow: true } };
  const title = `Free Past Questions — ${program.name}`;
  const description = `Free past questions and answers for ${program.name} courses. ${program.courses.length} courses with ${fmt(program.questionCount)} questions to practice on OLLIN.`;
  return {
    title,
    description,
    alternates: { canonical: `/past-questions/program/${program.slug}` },
    openGraph: {
      title,
      description,
      url: `${SITE_URL}/past-questions/program/${program.slug}`,
      type: "website",
    },
  };
}

export default async function ProgramPastQuestionsPage({ params }: Props) {
  const { program: raw } = await params;
  const program = await getProgramPage(decodeURIComponent(raw).toLowerCase());
  if (!program) notFound();

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_URL}/` },
      { "@type": "ListItem", position: 2, name: "Past questions", item: `${SITE_URL}/past-questions` },
      {
        "@type": "ListItem",
        position: 3,
        name: program.name,
        item: `${SITE_URL}/past-questions/program/${program.slug}`,
      },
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
        <span className="text-[var(--ink)]">{program.name}</span>
      </nav>

      <div className="landing-hero mt-3">
        <div>
          <h1 className="greeting">{`${program.name} past questions`}</h1>
          <p className="greeting-sub">
            {`${fmt(program.courses.length)} courses with free past questions for this programme. Each course page shows the quiz sets and sample questions. Sign in to take a quiz.`}
          </p>
        </div>
      </div>

      <section className="mt-7">
        <div className="section-head">
          <h2>{`Courses in ${program.name}`}</h2>
        </div>
        <div className="list-card">
          {program.courses.map((course) => (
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
                  {course.code ? `${course.code} ${course.name}` : course.name}
                </span>
                <span className="block text-xs text-[var(--ink-muted)] mt-0.5">
                  {`${fmt(course.quizCount)} quiz sets · ${fmt(course.questionCount)} questions`}
                </span>
              </span>
              <ArrowRight className="w-4 h-4 shrink-0 text-[var(--ink-faint)]" />
            </Link>
          ))}
        </div>
      </section>

      <p className="mt-6 text-sm">
        <Link href="/past-questions" className="no-underline hover:underline">
          ← See all programmes and courses
        </Link>
      </p>
    </PublicShell>
  );
}
