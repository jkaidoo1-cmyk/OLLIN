"use client";

import Link from "next/link";
import { Brand } from "@/components/Logo";
import { BottomNav } from "@/components/BottomNav";
import { Sidebar } from "@/components/Sidebar";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { isLocalMode, getLocalUser, getUnreadCount } from "@/lib/local";
import { isAdmin } from "@/lib/admin";
import { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { warmResource } from "@/lib/prefetch";
import { loadMyQuizzes, loadQuizzes } from "@/lib/quizzes-sync";
import { warmOfflinePages, markOfflineOwner } from "@/lib/offline";
import { recallSession, rememberSession } from "@/lib/offline-session";
import { flushPendingAttempts } from "@/lib/offline-quiz";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [local, setLocal] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [sideOpen, setSideOpen] = useState(true);
  const supabase = createClient();

  // The desktop side menu slides in and out. Remember the last choice.
  useEffect(() => {
    try {
      if (localStorage.getItem("ollin-side-menu") === "closed") {
        queueMicrotask(() => setSideOpen(false));
      }
    } catch { /* storage blocked */ }
  }, []);
  const setSideMenu = (open: boolean) => {
    setSideOpen(open);
    try {
      localStorage.setItem("ollin-side-menu", open ? "open" : "closed");
    } catch { /* storage blocked */ }
  };
  useEffect(() => {
    if (!sideOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSideMenu(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sideOpen]);

  useEffect(() => {
    // Two dashboard routes are legitimately used by admins: the quiz edit page
    // (reached from the admin Quizzes list) and their own profile — the only
    // screen with password change and preferences. Redirecting off the profile
    // left admin accounts no way to change their password at all.
    const isEditPage = typeof window !== "undefined" && window.location.search.includes("edit=");
    const adminMayStay = isEditPage || pathname === "/dashboard/profile";
    const getUser = async () => {
      if (isLocalMode()) {
        const localUser = getLocalUser();
        if (localUser) {
          // Admins administrate — they don't use the student dashboard.
          // (Exception: the quiz edit page, reached from the admin panel.)
          if (isAdmin() && !adminMayStay) {
            router.replace("/admin");
            return;
          }
          // Show a storage notice only when the server is NOT persisting to a
          // shared database — a healthy server session is not a local.
          try {
            const res = await fetch("/api/backend-status");
            const data = await res.json();
            if (data.persistent === false) setLocal(true);
          } catch { /* assume server fine */ }
          return;
        }
      }

      // Use the app's session cookie (works in both local and Supabase mode).
      let unreachable = false;
      try {
        // Shared with the dashboard page, which needs the same answer — one
        // request per page load instead of two 1-2s round trips.
        const meData = await warmResource<{ ok: boolean; user?: { id: string; email?: string | null; full_name?: string | null; role?: string } }>("me", async () => {
          const res = await fetch("/api/auth/me");
          const data = await res.json().catch(() => ({}));
          return { ok: res.ok, ...data };
        });
        if (meData?.ok && meData.user) {
          // Remember who these screens belong to: offline nothing can be
          // asked, and without this the app looked signed out.
          rememberSession(meData.user);
          markOfflineOwner(meData.user.email || meData.user.id);
          // Admins go to the admin console (except on the quiz edit page).
          if (meData.user.role === "admin" && !adminMayStay) {
            router.replace("/admin");
            return;
          }
          return;
        }
        // An empty answer with no connection is not a signed-out answer.
        unreachable = typeof navigator !== "undefined" && navigator.onLine === false;
      } catch {
        unreachable = true;
      }
      // Offline, the account last signed in on this device stands in, so the
      // cached screens render instead of a login screen that can't sign anyone
      // in without a connection.
      if (unreachable && recallSession()) return;
      if (!supabase) { router.push("/login"); return; }
      const { data } = await supabase.auth.getUser();
      if (!data.user) {
        router.push("/login");
        return;
      }
    };
    getUser();
  }, [supabase, router, pathname]);

  useEffect(() => {
    // Works in both local and Supabase mode: the count comes from
    // /api/notifications. Refresh on route change, tab focus and a 30s poll so
    // a new notification lights the bell without a reload.
    const refresh = () => {
      getUnreadCount().then(setUnreadCount).catch(() => {});
    };
    refresh();
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener("notifications-updated", refresh);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("notifications-updated", refresh);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [pathname]);

  // Warm page data while the student is still on the current page, so
  // navigating to any dashboard page renders content on first paint.
  //
  // The lists load in a set order: the frame is already on screen, then the
  // dashboard, then the test quizzes, then the notifications. Running them in
  // a chain keeps the later ones from delaying the screens the student is
  // likely to open first. Each list is cached, so a warm copy is shown at
  // once and the network is only asked what changed.
  useEffect(() => {
    let cancelled = false;
    const warmInOrder = async () => {
      // 1. The dashboard: quizzes and attempts.
      await Promise.all([
        warmResource("quizzes", loadQuizzes),
        warmResource("my-quizzes", loadMyQuizzes),
        warmResource("my-attempts", async () => {
          try {
            const res = await fetch("/api/attempts?mine=true");
            if (!res.ok) return [];
            const data = await res.json();
            return data.attempts || [];
          } catch { return []; }
        }),
      ]).catch(() => {});
      if (cancelled) return;

      // 2. Test quizzes: the class's courses and the links they are grouped by.
      await Promise.all([
        warmResource("courses", async () => {
          try {
            const res = await fetch("/api/courses?mine=1");
            const data = await res.json();
            return data.courses || [];
          } catch { return []; }
        }),
        warmResource("saved-quizzes", async () => {
          try {
            const res = await fetch("/api/saved-quizzes?mine=1");
            const data = await res.json();
            return data.saved || [];
          } catch { return []; }
        }),
      ]).catch(() => {});
      if (cancelled) return;

      // 3. Notifications, so the bell is filled before that page is opened.
      await warmResource("notifications", async () => {
        try {
          const res = await fetch("/api/notifications");
          if (!res.ok) return [];
          const data = await res.json();
          return data.notifications || [];
        } catch { return []; }
      }).catch(() => {});
    };
    warmInOrder();
    return () => { cancelled = true; };
  }, []);

  // Offline copies of the quiz views. The worker fetches them with this
  // session's cookies, so no private page is ever stored at install time.
  // Re-warmed whenever the connection comes back.
  useEffect(() => {
    warmOfflinePages();
    window.addEventListener("online", warmOfflinePages);
    return () => window.removeEventListener("online", warmOfflinePages);
  }, []);

  // Results marked while offline are filed with the server as soon as there is
  // a connection — on any dashboard visit and whenever the device reconnects.
  useEffect(() => {
    const flush = () => {
      flushPendingAttempts().catch(() => {});
    };
    flush();
    window.addEventListener("online", flush);
    return () => window.removeEventListener("online", flush);
  }, []);

  return (
    <div className={`min-h-screen app-shell${sideOpen ? " side-open" : ""}`}>
      <Sidebar
        unreadCount={unreadCount}
        open={sideOpen}
        onOpen={() => setSideMenu(true)}
        onClose={() => setSideMenu(false)}
      />
      {sideOpen && (
        <button
          type="button"
          className="side-scrim"
          aria-label="Hide menu"
          tabIndex={-1}
          onClick={() => setSideMenu(false)}
        />
      )}

      <div className="app-main">
        {local && (
          <div className="bg-[#0b5d34] text-white/90 text-center py-1 text-[11px] font-medium">
            Limited storage — data is saved on this server only and may not persist
          </div>
        )}

        <header className="app-topbar">
          <div className="app-column h-16 flex items-center justify-between">
            <Link href="/dashboard" className="flex items-center gap-2 no-underline">
              <Brand />
            </Link>

            <div className="flex items-center gap-2.5">
              <Link
                href="/dashboard/notifications"
                replace
                className="icon-btn relative"
                aria-label="Notifications"
              >
                <Bell className="w-[18px] h-[18px]" />
                {unreadCount > 0 && (
                  <span className="absolute top-1 right-1 w-2 h-2 bg-[#ef4444] rounded-full ring-2 ring-white" />
                )}
              </Link>
            </div>
          </div>
        </header>

        <main className="app-column pt-2 pb-32">
          {children}
        </main>

        <BottomNav />
      </div>
    </div>
  );
}
