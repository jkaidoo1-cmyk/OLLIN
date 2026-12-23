"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, ClipboardList, Plus, Share2, Sparkles } from "lucide-react";
import { Brand, BrandMark, FawhodieLockup } from "@/components/Logo";
import { isLocalMode, getLocalUser } from "@/lib/local";

export default function Home() {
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
          href={authed ? "/dashboard/test-quizzes" : "/login"}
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
              Sign in and take practice quizzes. Retake them as often as you like.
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
          <div className="flex items-start justify-between gap-4">
            <div className="flex flex-col self-stretch">
              <div className="flex items-center gap-0.5 mb-3">
                <BrandMark />
                <span className="brand-word text-base">Ollin</span>
              </div>
              <div className="flex flex-1 flex-col items-start justify-between gap-1.5 text-xs text-[var(--ink-muted)] sm:flex-none sm:justify-start">
                <Link href="/dashboard" className="hover:text-[var(--ink)] no-underline">Dashboard</Link>
                <Link href="/join" className="hover:text-[var(--ink)] no-underline">Join a quiz</Link>
                <Link href="/support" className="hover:text-[var(--ink)] no-underline">Help &amp; support</Link>
              </div>
              <p className="hidden sm:block text-[11px] text-[var(--ink-faint)] mt-4">
                &copy; {new Date().getFullYear()} Ollin. All rights reserved.
              </p>
            </div>
            {/* Right column: the emblem sits at the Ollin mark's height, and the credit
                runs from the Dashboard row down to the copyright line. */}
            <div className="flex flex-col items-end self-stretch">
              {/* Offset so the emblem's top edge lines up with the Ollin ring's top edge. */}
              <FawhodieLockup className="mt-[5.5px]" />
              {/* Same size as the footer links; the brand and the name stay larger.
                  On wide screens the lines spread from the Dashboard row to the
                  copyright line. On small screens the block stays compact and
                  starts on the Dashboard row. */}
              <p className="mt-[2.6px] flex w-[200px] flex-1 flex-col items-end justify-between text-right text-xs leading-[22.5px] text-[var(--ink-muted)]">
                <span>Outsourced and made available</span>
                <span>to the university by</span>
                <span>
                  <span className="text-[15px]">@FAWOHODIE</span> led by
                </span>
                <span>
                  <span className="text-[15px]">ARTHUR GIDEON ASANTE</span>.
                </span>
              </p>
            </div>
          </div>
          {/* On small screens the copyright is centred on its own line, so it does not wrap. */}
          <p className="sm:hidden text-[11px] text-[var(--ink-faint)] mt-4 text-center">
            &copy; {new Date().getFullYear()} Ollin. All rights reserved.
          </p>
        </div>
      </footer>
    </div>
  );
}
