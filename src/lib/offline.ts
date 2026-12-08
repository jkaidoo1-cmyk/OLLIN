"use client";

/**
 * Offline support helpers.
 *
 * The service worker (public/sw.js) owns the cached copies of the dashboard
 * screens and the read-only quiz/attempt APIs. These helpers only ask it to
 * refresh that cache, and drop it when the device changes hands.
 */

/** Ask the worker to store the dashboard screens and their data for offline use. */
export function warmOfflinePages(): void {
  if (typeof window === "undefined" || typeof navigator === "undefined") return;
  if (!("serviceWorker" in navigator)) return;
  if (navigator.onLine === false) return; // nothing to fetch
  navigator.serviceWorker.ready
    .then((registration) => {
      const worker = registration.active || navigator.serviceWorker.controller;
      worker?.postMessage({ type: "warm-offline" });
    })
    .catch(() => {
      /* no worker (dev server, unsupported browser) — online behaviour is unchanged */
    });
}

/** Whose data the offline copies belong to (email, or id when there is none). */
const OWNER_KEY = "ollin:offline-owner";

/** Record the account the cached pages and API responses were fetched for. */
export function markOfflineOwner(owner: string): void {
  if (typeof window === "undefined" || !owner) return;
  try {
    window.localStorage.setItem(OWNER_KEY, owner);
  } catch {
    /* storage blocked */
  }
}

function offlineOwner(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(OWNER_KEY);
  } catch {
    return null;
  }
}

/**
 * Delete every offline copy this app keeps.
 *
 * The cache is per origin, not per user, so a different person signing in on
 * the same device would otherwise open the previous account's cached quizzes
 * and attempts. Pass the account that is signing in: when the copies already
 * belong to them they are kept, because they are the only data an offline
 * launch has. Clearing also drops the marker, so the next sign-in refills from
 * scratch.
 */
export async function clearOfflineData(keepFor?: string | null): Promise<void> {
  if (keepFor && offlineOwner() === keepFor) return;

  // Papers saved on the device (with their answer keys) and results waiting to
  // be filed belong to the account that stored them.
  try {
    const { clearOfflineQuizData } = await import("./offline-quiz");
    clearOfflineQuizData();
  } catch {
    /* storage unavailable */
  }
  try {
    window.localStorage.removeItem(OWNER_KEY);
  } catch {
    /* storage blocked */
  }
  if (typeof caches === "undefined") return;
  try {
    const names = await caches.keys();
    await Promise.all(names.map((name) => caches.delete(name)));
  } catch {
    /* storage unavailable — nothing was stored either */
  }
}
