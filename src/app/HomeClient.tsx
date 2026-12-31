"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, ClipboardList, Plus, Share2, Sparkles } from "lucide-react";
import { Brand, BrandMark, FawhodieLockup } from "@/components/Logo";
import { isLocalMode, getLocalUser } from "@/lib/local";

export function HomeClient() {
  const [authed, setAuthed] = useState(false);

  // Reflect an existing session so the header doesn't read as logged-out.
  useEffect(() => {
    (async () => {
      if (isLocalMode() && getLocalUser()) {
        setAuthed(true);
        return;
      }
      try {
        const res = await fetch("/api/auth/me");
        setAuthed(res.ok);
      } catch { /* show logged-out header */ }
    })();
  }, []);

  return (
    <div className="min-h-screen flex flex-col">
      <header className="app-topbar">
        <div className="app-column landing-column h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2 no-underline">
            <Brand />
          </Link>

          <div className="flex items-center gap-3">
            <Link href={authed ? "/dashboard" : "/login"} className="btn-primary text-sm whitespace-nowrap">
              {authed ? "Dashboard" : "Log in"}
            </Link>
          </div>
        </div>
      </header>

      <main className="app-column landing-column flex-1 pt-4 pb-16">
        <div className="landing-hero">
          <div>
            <h1 className="greeting">Turn your notes into a quiz.</h1>
            <p className="greeting-sub">
              Make a quiz, jump in with a code, or take free test quizzes from
              past questions for your courses.
            </p>

          </div>

          <Link href={authed ? "/dashboard/create" : "/login"} className="hero-card block no-underline">
            <h2>Create a new quiz</h2>
            <p>Add questions, set a pass mark and share it in seconds.</p>
            <span className="hero-btn">
              <Plus className="w-4 h-4" />
              New quiz
            </span>
          </Link>
        </div>

        {/* Test quizzes are free practice runs for the student's own courses. */}
        <Link
          href={authed ? "/dashboard/test-quizzes" : "/past-questions"}
          className="list-card flex items-center gap-3 px-4 py-3.5 mt-4 no-underline hover:bg-[#fafafa] transition-colors"
        >
          <span className="tile-icon shrink-0">
            <BookOpen className="w-5 h-5" />
          </span>
          <span className="flex-1 min-w-0">
            <span className="block text-sm font-bold text-[var(--ink)]">
              Free test quizzes from past questions for your courses
            </span>
            <span className="block text-xs text-[var(--ink-muted)] mt-0.5">
              Browse courses. Sign in and take practice quizzes. Retake them as often as you like.
            </span>
          </span>
          <ArrowRight className="w-4 h-4 shrink-0 text-[var(--ink-faint)]" />
        </Link>

        <div className="mt-7">
          <div className="section-head">
            <h2>How it works</h2>
          </div>
          <div className="list-card landing-steps">
            {[
              { num: "01", title: "Upload your material", desc: "Paste notes or upload a PDF/DOCX file.", icon: ClipboardList },
              { num: "02", title: "Generate questions", desc: "Review and edit the questions before publishing.", icon: Sparkles },
              { num: "03", title: "Share one code", desc: "Classmates join by code and see their results.", icon: Share2 },
            ].map((item) => (
              <div key={item.num} className="list-row">
                <span className="tile-icon">
                  <item.icon className="w-5 h-5" />
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-bold text-[var(--ink)]">{item.title}</span>
                  <span className="block text-xs text-[var(--ink-muted)] mt-0.5">{item.desc}</span>
                </span>
                <span className="list-num text-[11px] font-bold text-[var(--ink-faint)]">{item.num}</span>
              </div>
            ))}
          </div>
        </div>
      </main>

      <footer className="border-t border-[var(--border)] bg-[var(--surface)]">
        <div className="app-column landing-column py-6">
          {/* Two columns: the Ollin brand and the links on the left, the Fawhodie
              emblem and the credit on the right. One copyright line sits in the
              last row: under the links on wide screens, centred on small screens. */}
          <div className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-3">
            <div className="flex items-center gap-0.5">
              <BrandMark />
              <span className="brand-word text-base">Ollin</span>
            </div>
            {/* The emblem box is taller than the Ollin mark box. h-0 keeps the first
                row at the mark's height, so the links and the credit keep the same
                top line. The top margin lines the emblem up with the ring's top. */}
            <FawhodieLockup className="mt-[5.5px] h-0 items-start justify-self-end" />
            <div className="flex flex-col items-start gap-1.5 text-xs text-[var(--ink-muted)]">
              <Link href="/dashboard" className="hover:text-[var(--ink)] no-underline">Dashboard</Link>
              <Link href="/past-questions" className="hover:text-[var(--ink)] no-underline">Past questions</Link>
              <Link href="/join" className="hover:text-[var(--ink)] no-underline">Join a quiz</Link>
              <Link href="/support" className="hover:text-[var(--ink)] no-underline">Help &amp; support</Link>
            </div>
            {/* Three lines under the emblem, right-aligned to it. The first line starts
                on the Dashboard row. Same size as the links; the brand and the name
                stay larger. On wide screens it spans the last two rows. */}
            <p className="flex w-max flex-col items-end text-right text-xs leading-[22.5px] text-[var(--ink-muted)] sm:row-span-2 sm:self-start">
              <span className="whitespace-nowrap">Outsourced and made available</span>
              <span className="whitespace-nowrap">
                to the university by <span className="text-[15px]">@FAWOHODIE</span>
              </span>
              <span className="whitespace-nowrap">
                led by <span className="text-[15px]">ARTHUR GIDEON ASANTE</span>.
              </span>
            </p>
            <p className="col-span-2 mt-1 text-center text-[11px] text-[var(--ink-faint)] sm:col-span-1 sm:text-left">
              &copy; {new Date().getFullYear()} Ollin. All rights reserved.
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
