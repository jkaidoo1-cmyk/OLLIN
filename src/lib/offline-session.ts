"use client";

/**
 * The account last signed in on this device.
 *
 * Offline there is nothing to ask: /api/auth/me can't answer, and a login
 * request can't be checked. Without a remembered identity the dashboard
 * treated that as "signed out" and sent the student to /login, where an
 * offline sign-in is impossible too — so opening the installed app with no
 * connection showed nothing at all, however much cached data was on the
 * device.
 *
 * This is not a credential and never authorises anything: every online
 * request is still gated by the session cookie. It only lets the cached
 * screens know whose data they are showing while the network is gone.
 */

export interface RecalledSession {
  id: string;
  email: string | null;
  full_name: string | null;
  role: string;
  at: number;
}

const KEY = "ollin:last-session";

/** Forget accounts nobody has signed into for a month. */
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

interface SessionLike {
  id?: string;
  email?: string | null;
  full_name?: string | null;
  role?: string | null;
}

/** Record who signed in — from the login response or /api/auth/me. */
export function rememberSession(user: SessionLike | null | undefined): void {
  if (typeof window === "undefined" || !user?.id) return;
  try {
    const entry: RecalledSession = {
      id: user.id,
      email: user.email ?? null,
      full_name: user.full_name ?? null,
      role: user.role || "student",
      at: Date.now(),
    };
    window.localStorage.setItem(KEY, JSON.stringify(entry));
  } catch {
    /* storage blocked — offline then falls back to signing in online */
  }
}

/** The remembered account, or null when there is none (or it is too old). */
export function recallSession(): RecalledSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as RecalledSession | null;
    if (!parsed?.id || typeof parsed.at !== "number") return null;
    if (Date.now() - parsed.at > MAX_AGE_MS) return null;
    return parsed;
  } catch {
    return null;
  }
}

/** Drop the remembered account (logout). */
export function forgetSession(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    /* storage blocked */
  }
}
