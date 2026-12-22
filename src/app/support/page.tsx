"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { BrandMark } from "@/components/Logo";
import { BottomNav } from "@/components/BottomNav";
import { Sidebar } from "@/components/Sidebar";
import { ArrowLeft, Check, LifeBuoy, Loader2, Send, UserRound } from "lucide-react";
import { usePendingAction } from "@/lib/use-pending-action";

/**
 * Help desk: quick-topic chips for the subject, a signed-in identity row (so
 * logged-in users skip the name/contact fields they don't need), a submit
 * button that waits for a real message, and a success state with "Send another".
 */

const QUICK_TOPICS = [
  "Quiz code not working",
  "Can't log in",
  "Wrong course or year",
  "Score looks wrong",
  "Account details need changing",
  "Something else",
] as const;

const LABEL = "block text-xs font-semibold text-[var(--ink-soft)] mb-1.5";

export default function SupportPage() {
  const [form, setForm] = useState({ name: "", contact: "", subject: "", message: "" });
  // A message must be sent once. The ref lock closes the window between the
  // click and React re-rendering the disabled button.
  const { pending: sending, begin, end } = usePendingAction();
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [back, setBack] = useState<{ href: string; label: string }>({ href: "/", label: "Back to OLLIN" });
  const [me, setMe] = useState<{ full_name: string; email: string } | null>(null);

  useEffect(() => {
    // Students who came from the dashboard go back there.
    if (new URLSearchParams(window.location.search).get("from") === "dashboard") {
      queueMicrotask(() => setBack({ href: "/dashboard", label: "Back to dashboard" }));
    }
    // Prefill identity for logged-in senders (the API trusts the session anyway;
    // this just shows them who they're sending as and hides redundant fields).
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.user) {
          setMe({ full_name: d.user.full_name || "", email: d.user.email || "" });
          setBack({ href: "/dashboard", label: "Back to dashboard" });
          setForm((f) => ({ ...f, name: f.name || d.user.full_name || "", contact: f.contact || d.user.email || "" }));
        }
      })
      .catch(() => { /* guests fill the form themselves */ });
  }, []);

  const set = (k: keyof typeof form) => (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending) return;
    if (form.message.trim().length < 2) {
      setError("Please write your message before sending.");
      return;
    }
    if (!begin()) return;
    setError("");
    try {
      const res = await fetch("/api/support", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not send your message. Please try again.");
      } else {
        setSent(true);
      }
    } catch {
      setError("Could not reach the server. Please check your connection and try again.");
    } finally {
      end();
    }
  };

  const canSend = form.message.trim().length >= 2 && !sending;

  // Signed-in visitors keep the full app shell (sidebar on desktop, bottom nav
  // on phones) so the help desk stays part of the dashboard; guests get a
  // plain page with a header.
  const inShell = !!me;

  const content = (
    <main className={`support-column py-6${inShell ? " pb-32 sm:pb-24" : ""}`}>
      <Link href={back.href} className="inline-flex items-center gap-1.5 text-sm text-[var(--ink-muted)] hover:text-[var(--ink)] mb-6 no-underline">
        <ArrowLeft className="w-4 h-4" /> {back.label}
      </Link>

      <div className="mb-5">
        <span className="tile-icon mb-3">
          <LifeBuoy className="w-5 h-5" />
        </span>
        <h1 className="greeting">Help &amp; support</h1>
        <p className="greeting-sub mt-1">
          Stuck with a quiz code, your account, or anything else in OLLIN?
          Send a message and the admin will get back to you.
        </p>
      </div>

      {sent ? (
        <div className="app-card text-center" style={{ background: "#e7f5ec", borderColor: "#cbe8d6" }}>
          <div className="w-10 h-10 rounded-full bg-green-100 text-green-600 flex items-center justify-center mx-auto mb-3">
            <Check className="w-5 h-5" />
          </div>
          <h2 className="text-base font-semibold text-[var(--ink)] mb-1">Message sent</h2>
          <p className="text-sm text-[var(--ink-muted)] mb-4">
            The admin has been notified and will reply soon
            {me ? " — the reply will arrive in your notifications" : ""}.
          </p>
          <div className="flex items-center justify-center gap-4">
            <Link href={back.href} className="text-sm text-green-700 hover:text-green-800 font-medium no-underline">
              {back.label}
            </Link>
            <button
              type="button"
              onClick={() => { setSent(false); setForm((f) => ({ ...f, subject: "", message: "" })); }}
              className="text-sm text-[var(--ink-muted)] hover:text-[var(--ink)] font-medium"
            >
              Send another
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={submit} className="app-card space-y-4">
          {error && (
            <div role="alert" className="bg-red-50 border border-red-200 rounded-xl p-3 text-sm text-red-700">
              {error}
            </div>
          )}

          {/* Signed-in identity — replaces the name/contact fields */}
          {me ? (
            <div className="flex items-center gap-3 bg-[var(--surface-2)] border border-[var(--border)] rounded-xl px-3 py-2.5 mb-4">
              <span className="w-8 h-8 rounded bg-green-50 text-green-600 flex items-center justify-center shrink-0">
                <UserRound className="w-4 h-4" />
              </span>
              <span className="flex-1 min-w-0 text-sm">
                <span className="block font-semibold text-[var(--ink)] truncate">
                  Sending as {me.full_name || me.email}
                </span>
                <span className="block text-xs text-[var(--ink-muted)]">The admin can reply straight to your account</span>
              </span>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
              <div>
                <label htmlFor="sup-name" className={LABEL}>
                  Your name <span className="text-[var(--ink-faint)] font-normal">(optional)</span>
                </label>
                <input
                  id="sup-name"
                  value={form.name}
                  onChange={set("name")}
                  maxLength={80}
                  placeholder="e.g. Ama Mensah"
                  className="input-field"
                />
              </div>
              <div>
                <label htmlFor="sup-contact" className={LABEL}>
                  Email or phone <span className="text-[var(--ink-faint)] font-normal">(so we can reply)</span>
                </label>
                <input
                  id="sup-contact"
                  value={form.contact}
                  onChange={set("contact")}
                  maxLength={120}
                  placeholder="e.g. ama@example.com"
                  className="input-field"
                />
              </div>
            </div>
          )}

          <div className="mb-4">
            <label htmlFor="sup-subject" className={LABEL}>
              What is it about?
            </label>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {QUICK_TOPICS.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, subject: t }))}
                  className={`chip${form.subject === t ? " active" : ""}`}
                >
                  {t}
                </button>
              ))}
            </div>
            <input
              id="sup-subject"
              value={form.subject}
              onChange={set("subject")}
              maxLength={120}
              placeholder="Or type your own topic"
              className="input-field"
            />
          </div>

          <div className="mb-5">
            <label htmlFor="sup-message" className={LABEL}>
              Message <span className="text-red-500">*</span>
            </label>
            <textarea
              id="sup-message"
              value={form.message}
              onChange={set("message")}
              maxLength={2000}
              rows={6}
              required
              placeholder="Describe the problem or your question — include the quiz code if it's about a specific quiz…"
              className="input-field resize-y"
            />
            <p className="text-xs text-[var(--ink-faint)] mt-1 text-right">{form.message.length}/2000</p>
          </div>

          <button
            type="submit"
            disabled={!canSend}
            data-pending={sending || undefined}
            className="btn-primary w-full sm:w-auto"
          >
            {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            {sending ? "Sending…" : "Send message"}
          </button>
        </form>
      )}
    </main>
  );

  if (inShell) {
    return (
      <div className="min-h-screen app-shell">
        <Sidebar />
        <div className="app-main">
          {content}
          <BottomNav />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--background)]">
      <header className="app-topbar">
        <div className="app-column h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2 no-underline">
            <BrandMark />
            <span className="brand-word">Ollin</span>
          </Link>
          <Link href="/login" className="section-link">
            Log in
          </Link>
        </div>
      </header>
      {content}
    </div>
  );
}
