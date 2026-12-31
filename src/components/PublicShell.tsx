import Link from "next/link";
import type { ReactNode } from "react";
import { Brand, BrandMark } from "@/components/Logo";

/**
 * Small page frame for the public past-question pages: header with the brand
 * and a log-in button, plus a short footer with links. Server component, so
 * all links are in the first HTML response for search engines.
 */
export function PublicShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col">
      <header className="app-topbar">
        <div className="app-column landing-column h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2 no-underline">
            <Brand />
          </Link>
          <div className="flex items-center gap-3">
            <Link href="/login" className="btn-primary text-sm whitespace-nowrap">
              Log in
            </Link>
          </div>
        </div>
      </header>

      <main className="app-column landing-column flex-1 pt-4 pb-16">{children}</main>

      <footer className="border-t border-[var(--border)] bg-[var(--surface)]">
        <div className="app-column landing-column py-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-0.5">
              <BrandMark />
              <span className="brand-word text-base">Ollin</span>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--ink-muted)]">
              <Link href="/past-questions" className="hover:text-[var(--ink)] no-underline">
                Past questions
              </Link>
              <Link href="/join" className="hover:text-[var(--ink)] no-underline">
                Join a quiz
              </Link>
              <Link href="/support" className="hover:text-[var(--ink)] no-underline">
                Help &amp; support
              </Link>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
