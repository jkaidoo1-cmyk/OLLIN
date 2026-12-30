"use client";

import { useEffect, useState } from "react";
import { ChevronDown, ChevronRight, Download, Eye, EyeOff, GraduationCap, KeyRound, LifeBuoy, Loader2, LogOut, UserRound } from "lucide-react";
import { BrandSpinner } from "@/components/Logo";
import { useToast } from "@/components/ui/toast";
import { useRouter } from "next/navigation";
import { isLocalMode, disableLocalMode, clearLocalUser, getLocalUser } from "@/lib/local";
import { createClient } from "@/lib/supabase/client";
import { usePendingAction } from "@/lib/use-pending-action";
import { getResource, invalidateResource, putResource, warmResource } from "@/lib/prefetch";
import { loadMyQuizzes } from "@/lib/quizzes-sync";

/**
 * Student profile — settings-list layout.
 *
 * A green identity banner up top, then everything else is a calm
 * settings list: each row shows its current value and only expands
 * into an editor when tapped (progressive disclosure), so the page
 * reads at a glance instead of showing every form at once.
 */

interface Me {
  id: string;
  email: string;
  full_name: string;
  role: string;
  program_id?: string | null;
  current_year?: number | null;
  current_semester?: number | null;
}

type OpenSection = "programme" | "year" | "semester" | "password" | "install" | null;

/** Chrome/Edge fire beforeinstallprompt with this shape; lib.dom doesn't declare it. */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const isIos = () =>
  typeof navigator !== "undefined" &&
  (/iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)); // iPadOS 13+

export default function ProfilePage() {
  const toast = useToast();
  const router = useRouter();
  const supabase = createClient();
  const [me, setMe] = useState<Me | null>(null);
  // The API returns the program's id; the banner names the program the student
  // is enrolled in, so resolve the label once the id is known.
  const [programName, setProgramName] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState<OpenSection>(null);

  const { pending: savingYear, begin: beginYear, end: endYear } = usePendingAction();
  const [savedYearFlash, setSavedYearFlash] = useState<number | null>(null);
  const { pending: savingSemester, begin: beginSemester, end: endSemester } =
    usePendingAction();
  const [savedSemesterFlash, setSavedSemesterFlash] = useState<number | null>(null);

  /**
   * After a year, semester or course change the class's quiz list is rebuilt.
   * A toast says the site is updating while that runs, then a second toast says
   * the list is ready. Both lists are only asked what changed.
   */
  const refreshAfterClassChange = async () => {
    toast.info("Updating your quizzes…");
    invalidateResource("courses");
    invalidateResource("saved-quizzes");
    invalidateResource("my-quizzes");
    invalidateResource("dashboard");
    invalidateResource("me");
    try {
      await Promise.all([
        warmResource("courses", async () => {
          const res = await fetch("/api/courses?mine=1");
          const data = await res.json().catch(() => ({ courses: [] }));
          return data.courses || [];
        }),
        warmResource("saved-quizzes", async () => {
          const res = await fetch("/api/saved-quizzes?mine=1");
          const data = await res.json().catch(() => ({ saved: [] }));
          return data.saved || [];
        }),
      ]);
      await loadMyQuizzes();
      toast.success("Your quizzes are ready");
    } catch {
      // Offline: the copies on the device stay, and the next visit asks again.
      toast.info("Your quizzes will update when the connection is back");
    }
  };

  // Programme picker: students choose their own course, so it is loaded when
  // the row is opened rather than on every profile visit.
  const [programs, setPrograms] = useState<
    Array<{ id: string; code?: string; name?: string; department?: string | null }>
  >([]);
  // Which department is expanded in the programme picker. 31+ programmes in a
  // flat list is a scroll hunt; each department opens to its own short list.
  const [openDepartment, setOpenDepartment] = useState<string | null>(null);
  const [loadingPrograms, setLoadingPrograms] = useState(false);
  const { pending: savingProgram, begin: beginProgram, end: endProgram } = usePendingAction();

  // Password form
  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const { pending: savingPw, begin: beginPw, end: endPw } = usePendingAction();
  const [showPw, setShowPw] = useState(false);

  // PWA install
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [installDone, setInstallDone] = useState(false);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault(); // keep our in-app entry point as the only trigger
      setInstallEvent(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", () => setInstallDone(true));
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  useEffect(() => {
    // Show the profile from the last visit at once; the fetch refreshes it.
    const cached = getResource<Me>("profile");
    if (cached) {
      queueMicrotask(() => {
        setMe(cached.data);
        setLoading(false);
      });
    }
    (async () => {
      try {
        const res = await fetch("/api/auth/me");
        if (res.ok) {
          const data = await res.json();
          setMe(data.user);
          putResource("profile", data.user);
          return;
        }
        // Local mode keeps the signed-in user in localStorage, which never
        // expires, while the session cookie has a 7-day TTL. Fall back to the
        // local user so the profile matches the rest of the dashboard.
        if (isLocalMode()) {
          const local = getLocalUser();
          if (local) {
            setMe({
              id: local.id,
              email: local.email,
              full_name: local.full_name,
              role: local.role || "student",
              program_id: local.program_id ?? null,
              current_year: local.current_year ?? 1,
              current_semester:
                typeof local.current_semester === "number" ? local.current_semester : null,
            });
            return;
          }
        }
      } catch { /* page shows signed-out state */ }
      finally { setLoading(false); }
    })();
  }, []);

  const programId = me?.program_id ?? null;
  useEffect(() => {
    if (!programId) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/programs");
        if (!res.ok) return;
        const data = await res.json();
        const programs = (data.programs || []) as Array<{ id?: string; name?: string; code?: string }>;
        const match = programs.find((p) => p?.id === programId);
        if (!cancelled && match) setProgramName(match.name || match.code || null);
      } catch { /* the banner keeps its neutral label */ }
    })();
    return () => { cancelled = true; };
  }, [programId]);

  const syncLocalMirror = (
    patch: Partial<{
      full_name: string;
      current_year: number;
      current_semester: number;
      program_id: string | null;
    }>
  ) => {
    try {
      const raw = localStorage.getItem("ollin_local_user");
      if (raw) {
        const u = JSON.parse(raw);
        Object.assign(u, patch);
        localStorage.setItem("ollin_local_user", JSON.stringify(u));
      }
    } catch { /* mirror is optional */ }
  };

  const saveYear = async (y: number) => {
    if (!me || y === me.current_year) { setOpen(null); return; }
    if (!beginYear()) return;
    // Optimistic: the row shows the new year at once, and goes back if the
    // server refuses it.
    const previous = me.current_year ?? null;
    setMe((m) => (m ? { ...m, current_year: y } : m));
    setOpen(null);
    try {
      const res = await fetch("/api/auth/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ current_year: y }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        syncLocalMirror({ current_year: y });
        putResource("profile", { ...me, current_year: y });
        invalidateResource("me");
        setSavedYearFlash(y);
        setTimeout(() => setSavedYearFlash(null), 1800);
        refreshAfterClassChange();
      } else {
        setMe((m) => (m ? { ...m, current_year: previous } : m));
        toast.error(data.error || "Could not update year");
      }
    } catch {
      setMe((m) => (m ? { ...m, current_year: previous } : m));
      toast.error("Could not update year. Check your connection.");
    } finally {
      endYear();
    }
  };

  const saveSemester = async (semester: number) => {
    if (!me || semester === me.current_semester) { setOpen(null); return; }
    if (!beginSemester()) return;
    const previous = me.current_semester ?? null;
    setMe((m) => (m ? { ...m, current_semester: semester } : m));
    setOpen(null);
    try {
      const res = await fetch("/api/auth/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ current_semester: semester }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        syncLocalMirror({ current_semester: semester });
        putResource("profile", { ...me, current_semester: semester });
        invalidateResource("me");
        setSavedSemesterFlash(semester);
        setTimeout(() => setSavedSemesterFlash(null), 1800);
        refreshAfterClassChange();
      } else {
        setMe((m) => (m ? { ...m, current_semester: previous } : m));
        toast.error(data.error || "Could not update semester");
      }
    } catch {
      setMe((m) => (m ? { ...m, current_semester: previous } : m));
      toast.error("Could not update semester. Check your connection.");
    } finally {
      endSemester();
    }
  };

  const openProgramme = async () => {
    if (open === "programme") { setOpen(null); return; }
    setOpen("programme");
    if (programs.length > 0 || loadingPrograms) return;
    setLoadingPrograms(true);
    try {
      const res = await fetch("/api/programs");
      if (res.ok) {
        const data = await res.json();
        setPrograms(Array.isArray(data.programs) ? data.programs : []);
      }
    } catch { toast.error("Could not load programmes. Check your connection."); }
    finally { setLoadingPrograms(false); }
  };

  const saveProgram = async (id: string) => {
    if (!me || id === (me.program_id ?? "")) { setOpen(null); return; }
    if (!beginProgram()) return;
    const previousId = me.program_id ?? null;
    const previousName = programName;
    const nextId = id || null;
    const match = programs.find((p) => p.id === nextId);
    // Optimistic: the picker and the banner move at once, and go back if the
    // server refuses it.
    setMe((m) => (m ? { ...m, program_id: nextId } : m));
    setProgramName(match ? match.name || match.code || null : null);
    setOpen(null);
    try {
      const res = await fetch("/api/auth/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ program_id: id || null }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        syncLocalMirror({ program_id: nextId });
        putResource("profile", { ...me, program_id: nextId });
        invalidateResource("me");
        refreshAfterClassChange();
      } else {
        setMe((m) => (m ? { ...m, program_id: previousId } : m));
        setProgramName(previousName);
        toast.error(data.error || "Could not update programme");
      }
    } catch {
      setMe((m) => (m ? { ...m, program_id: previousId } : m));
      setProgramName(previousName);
      toast.error("Could not update programme. Check your connection.");
    } finally {
      endProgram();
    }
  };

  const handleLogout = async () => {
    // Every place the browser can be remembered has to be cleared, or the next
    // page reload signs the user straight back in. The session this app
    // actually authenticates with is the server cookie, so the API call is what
    // really logs out — Supabase's own session and the local user key are
    // extras that used to be left behind.
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      // Leave nothing cached that belongs to this account — including the
      // service worker's offline copies of this student's quizzes and attempts.
      const { clearResourceCache } = await import("@/lib/prefetch");
      clearResourceCache();
      const { clearOfflineData } = await import("@/lib/offline");
      await clearOfflineData();
      const { forgetSession } = await import("@/lib/offline-session");
      forgetSession();
    } catch { /* offline — the cookie may survive, but nothing else will */ }
    if (isLocalMode()) disableLocalMode();
    clearLocalUser();
    try {
      if (supabase) await supabase.auth.signOut();
    } catch { /* no Supabase session to end */ }
    router.push("/");
    router.refresh();
  };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingPw) return;
    if (newPw.length < 6) {
      toast.error("New password must be at least 6 characters");
      return;
    }
    if (newPw !== confirmPw) {
      toast.error("New passwords do not match");
      return;
    }
    if (!beginPw()) return;
    try {
      const res = await fetch("/api/auth/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ current_password: currentPw, new_password: newPw }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        toast.success("Password changed");
        setCurrentPw("");
        setNewPw("");
        setConfirmPw("");
        setOpen(null);
      } else {
        toast.error(data.error || "Could not change password");
      }
    } catch {
      toast.error("Could not change password. Check your connection.");
    } finally {
      endPw();
    }
  };

  if (loading) {
    // The brand mark is the loading state, centred in the content area. A card
    // around a lone spinner read as a broken panel rather than a wait.
    return (
      <div className="min-h-[60vh] flex items-center justify-center" aria-busy="true">
        <BrandSpinner className="brand-spinner-lg" />
        <span className="sr-only">Loading your profile</span>
      </div>
    );
  }

  if (!me) {
    return (
      <div className="pt-2">
        <div className="app-card py-12 text-center">
          <span className="tile-icon mx-auto mb-3">
            <UserRound className="w-5 h-5" />
          </span>
          <p className="text-sm font-bold text-[var(--ink)]">You need to be logged in to view your profile</p>
        </div>
      </div>
    );
  }

  const handleInstall = async () => {
    if (installDone || window.matchMedia("(display-mode: standalone)").matches) return;
    if (installEvent) {
      await installEvent.prompt();
      const { outcome } = await installEvent.userChoice;
      if (outcome === "accepted") setInstallDone(true);
      setInstallEvent(null); // the prompt can only fire once
    }
  };

  const year = me.current_year || 1;
  const semester = me.current_semester ?? null;

  // Programmes grouped under the department that runs them, alphabetically.
  const programmesByDepartment = (() => {
    const groups = new Map<string, Array<{ id: string; code?: string; name?: string }>>();
    for (const p of programs) {
      const department = (p.department || "").trim() || "Other programmes";
      if (!groups.has(department)) groups.set(department, []);
      groups.get(department)!.push(p);
    }
    return [...groups.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([department, list]) => ({
        department,
        programmes: [...list].sort((a, b) =>
          (a.name || a.code || "").localeCompare(b.name || b.code || "")
        ),
      }));
  })();
  const pwLen = newPw.length;
  const pwScore = pwLen === 0 ? 0 : pwLen < 6 ? 1 : pwLen < 10 ? 2 : 3;
  const pwLabel = ["", "Too short — 6 minimum", "Decent", "Strong password"][pwScore];
  const pwColor = ["bg-[#e0e0e0]", "bg-red-400", "bg-amber-400", "bg-green-500"][pwScore];
  const pwMismatch = confirmPw.length > 0 && newPw !== confirmPw;

  return (
    <div className="pt-2 space-y-4">
      <div>
        <h1 className="greeting">Profile</h1>
        <p className="greeting-sub">Your account and preferences.</p>
      </div>

      {/* ── Identity banner ── */}
      <div
        className="rounded-[var(--radius-xl)] p-5 relative overflow-hidden"
        style={{ background: "linear-gradient(135deg, #0d6b3d 0%, #10804a 60%, #0f7a45 100%)" }}
      >
        <div className="absolute -top-10 -right-10 w-40 h-40 rounded-full bg-white/5" aria-hidden />
        <div className="absolute -bottom-14 -left-6 w-36 h-36 rounded-full bg-white/5" aria-hidden />
        <div className="relative flex items-center gap-4">
          {/* Neutral avatar: a person silhouette reads the same for every
              account, where a lone initial looked like a typo. */}
          <div className="w-16 h-16 rounded-full bg-white flex items-center justify-center text-[var(--primary-strong)] shrink-0 shadow-sm">
            <UserRound className="w-8 h-8" strokeWidth={2} aria-hidden />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold text-white truncate">{me.full_name || "Student"}</h2>
            <p className="text-sm text-white/70 truncate">{me.email}</p>
          </div>
        </div>
        <div className="relative flex flex-wrap items-center gap-1.5 mt-4">
          {/* An admin has no class year — showing "Year 1" was noise.
              The student's course sits on the same line as the year. */}
          {me.role !== "admin" && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/15 text-white text-xs font-medium min-w-0 max-w-full">
              <GraduationCap className="w-3 h-3 shrink-0" />
              <span className="truncate">
                Year {year}
                {programId && <> · {programName || "Programme assigned"}</>}
              </span>
            </span>
          )}
          {/* The student tag is not shown: students are the default role. */}
          {me.role !== "student" && (
            <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-white/15 text-white text-xs font-medium capitalize">
              {me.role}
            </span>
          )}
        </div>
      </div>

      {/* ── Settings list ── */}
      <div className="list-card divide-y divide-[#f0f0f0]">
        {/* Year row — expands to the picker. Students only. */}
        {me.role !== "admin" && (
        <div>
          <button
            type="button"
            onClick={() => setOpen(open === "year" ? null : "year")}
            aria-expanded={open === "year"}
            className="w-full flex items-center gap-3 px-4 py-3.5 hover:bg-[#fafafa] transition-colors text-left"
          >
            <span className="w-8 h-8 rounded-lg bg-[#e6f0e8] flex items-center justify-center shrink-0">
              <GraduationCap className="w-4 h-4 text-[#006633]" />
            </span>
            <span className="flex-1 min-w-0">
              <span className="block text-sm font-medium text-[#333]">Class year</span>
              <span className="block text-xs text-[#999]">
                {savedYearFlash ? `Saved — Year ${savedYearFlash}` : `Year ${year} · decides which courses you see`}
              </span>
            </span>
            <ChevronDown className={`w-4 h-4 text-[#ccc] shrink-0 transition-transform ${open === "year" ? "rotate-180" : ""}`} />
          </button>
          {open === "year" && (
            <div className="px-4 pb-4">
              <div className="grid grid-cols-3 gap-2">
                {[1, 2, 3, 4, 5, 6].map((y) => (
                  <button
                    key={y}
                    type="button"
                    disabled={savingYear}
                    data-pending={savingYear || undefined}
                    onClick={() => saveYear(y)}
                    className={`relative py-2.5 rounded-md text-sm font-medium border transition-colors ${
                      y === year
                        ? "bg-[#006633] text-white border-[#006633]"
                        : "bg-white text-[#333] border-[#e0e0e0] hover:border-[#006633] hover:text-[#006633]"
                    }`}
                  >
                    Year {y}
                    {savingYear && y === year && (
                      <Loader2 className="w-3 h-3 animate-spin absolute top-1.5 right-1.5" />
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
        )}

        {/* Semester row — which semester the student is sitting. */}
        {me.role !== "admin" && (
        <div>
          <button
            type="button"
            onClick={() => setOpen(open === "semester" ? null : "semester")}
            aria-expanded={open === "semester"}
            className="w-full flex items-center gap-3 px-4 py-3.5 hover:bg-[#fafafa] transition-colors text-left"
          >
            <span className="w-8 h-8 rounded-lg bg-[#e6f0e8] flex items-center justify-center shrink-0">
              <GraduationCap className="w-4 h-4 text-[#006633]" />
            </span>
            <span className="flex-1 min-w-0">
              <span className="block text-sm font-medium text-[#333]">Semester</span>
              <span className="block text-xs text-[#999]">
                {savedSemesterFlash
                  ? `Saved — ${savedSemesterFlash === 1 ? "First" : "Second"} semester`
                  : semester
                    ? `${semester === 1 ? "First" : "Second"} semester`
                    : "Not chosen yet"}
              </span>
            </span>
            <ChevronDown className={`w-4 h-4 text-[#ccc] shrink-0 transition-transform ${open === "semester" ? "rotate-180" : ""}`} />
          </button>
          {open === "semester" && (
            <div className="px-4 pb-4">
              <div className="grid grid-cols-2 gap-2">
                {[1, 2].map((s) => (
                  <button
                    key={s}
                    type="button"
                    disabled={savingSemester}
                    data-pending={savingSemester || undefined}
                    onClick={() => saveSemester(s)}
                    className={`relative py-2.5 rounded-md text-sm font-medium border transition-colors ${
                      s === semester
                        ? "bg-[#006633] text-white border-[#006633]"
                        : "bg-white text-[#333] border-[#e0e0e0] hover:border-[#006633] hover:text-[#006633]"
                    }`}
                  >
                    {s === 1 ? "First semester" : "Second semester"}
                    {savingSemester && s === semester && (
                      <Loader2 className="w-3 h-3 animate-spin absolute top-1.5 right-1.5" />
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
        )}

        {/* Programme row — students choose their own course. */}
        {me.role !== "admin" && (
        <div>
          <button
            type="button"
            onClick={openProgramme}
            aria-expanded={open === "programme"}
            className="w-full flex items-center gap-3 px-4 py-3.5 hover:bg-[#fafafa] transition-colors text-left"
          >
            <span className="w-8 h-8 rounded-lg bg-[#e6f0e8] flex items-center justify-center shrink-0">
              <GraduationCap className="w-4 h-4 text-[#006633]" />
            </span>
            <span className="flex-1 min-w-0">
              <span className="block text-sm font-medium text-[#333]">Course / programme</span>
              <span className="block text-xs text-[#999] truncate">
                {loadingPrograms
                  ? "Loading programmes…"
                  : programName || (programId ? "Programme set" : "Not chosen yet — pick yours")}
              </span>
            </span>
            <ChevronDown className={`w-4 h-4 text-[#ccc] shrink-0 transition-transform ${open === "programme" ? "rotate-180" : ""}`} />
          </button>
          {open === "programme" && (
            <div className="px-4 pb-4">
              {programs.length === 0 ? (
                <p className="text-xs text-[#999]">Your administrator hasn&apos;t added any programmes yet.</p>
              ) : (
                <div className="space-y-2">
                  {programmesByDepartment.map(({ department, programmes }) => {
                    const expanded = openDepartment === department;
                    const holdsMine = programmes.some(
                      (p) => (me.program_id ?? "") === p.id
                    );
                    return (
                      <div
                        key={department}
                        className="rounded-md border border-[#e0e0e0] bg-white overflow-hidden"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setOpenDepartment(expanded ? null : department)
                          }
                          aria-expanded={expanded}
                          className="w-full flex items-center gap-2 px-3 py-2.5 text-left hover:bg-[#fafafa] transition-colors"
                        >
                          <span className="flex-1 min-w-0 text-sm font-medium text-[#333] truncate">
                            {department}
                          </span>
                          {holdsMine && (
                            <span className="text-[10px] font-semibold uppercase tracking-wide text-[#006633]">
                              Mine
                            </span>
                          )}
                          <span className="text-[11px] text-[#999]">
                            {programmes.length}
                          </span>
                          <ChevronDown
                            className={`w-4 h-4 text-[#ccc] shrink-0 transition-transform ${
                              expanded ? "rotate-180" : ""
                            }`}
                          />
                        </button>
                        {expanded && (
                          <div className="px-2 pb-2 pt-2 space-y-1.5 border-t border-[#f0f0f0]">
                            {programmes.map((p) => {
                              const active = (me.program_id ?? "") === p.id;
                              return (
                                <button
                                  key={p.id}
                                  type="button"
                                  disabled={savingProgram}
                                  data-pending={savingProgram || undefined}
                                  onClick={() => saveProgram(p.id)}
                                  className={`w-full text-left px-3 py-2.5 rounded-md text-sm font-medium border transition-colors ${
                                    active
                                      ? "bg-[#006633] text-white border-[#006633]"
                                      : "bg-white text-[#333] border-[#e0e0e0] hover:border-[#006633] hover:text-[#006633]"
                                  }`}
                                >
                                  {p.code ? `${p.code} — ${p.name || ""}` : p.name || p.id}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {me.program_id && (
                    <button
                      type="button"
                      disabled={savingProgram}
                      onClick={() => saveProgram("")}
                      className="w-full text-left px-3 py-2.5 rounded-md text-sm font-medium border border-[#e0e0e0] bg-white text-[#999] hover:border-red-300 hover:text-red-600 transition-colors"
                    >
                      Clear my programme
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
        )}

        {/* Password row — expands to the form */}
        <div>
          <button
            type="button"
            onClick={() => setOpen(open === "password" ? null : "password")}
            aria-expanded={open === "password"}
            className="w-full flex items-center gap-3 px-4 py-3.5 hover:bg-[#fafafa] transition-colors text-left"
          >
            <span className="w-8 h-8 rounded-lg bg-[#e6f0e8] flex items-center justify-center shrink-0">
              <KeyRound className="w-4 h-4 text-[#006633]" />
            </span>
            <span className="flex-1 min-w-0">
              <span className="block text-sm font-medium text-[#333]">Password</span>
              <span className="block text-xs text-[#999]">Last changed by you · tap to update</span>
            </span>
            <ChevronDown className={`w-4 h-4 text-[#ccc] shrink-0 transition-transform ${open === "password" ? "rotate-180" : ""}`} />
          </button>
          {open === "password" && (
            <form onSubmit={changePassword} className="px-4 pb-4">
              <p className="text-xs text-[#999] mb-3">You&apos;ll need your current password to set a new one.</p>
              <div className="flex justify-end mb-2">
                <button
                  type="button"
                  onClick={() => setShowPw(!showPw)}
                  className="text-xs text-[#666] hover:text-[#006633] transition-colors inline-flex items-center gap-1"
                >
                  {showPw ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  {showPw ? "Hide" : "Show"}
                </button>
              </div>
              <input
                type={showPw ? "text" : "password"}
                value={currentPw}
                onChange={(e) => setCurrentPw(e.target.value)}
                className="input-field text-sm mb-3"
                placeholder="Current password"
                autoComplete="current-password"
                required
              />
              <input
                type={showPw ? "text" : "password"}
                value={newPw}
                onChange={(e) => setNewPw(e.target.value)}
                className="input-field text-sm mb-2"
                placeholder="New password (min. 6 characters)"
                autoComplete="new-password"
                required
              />
              <div className={`flex items-center gap-2 mb-3 ${pwLen === 0 ? "opacity-0" : ""}`}>
                <div className="flex gap-1 flex-1">
                  {[1, 2, 3].map((seg) => (
                    <div key={seg} className={`h-1 flex-1 rounded-full ${pwScore >= seg ? pwColor : "bg-[#e0e0e0]"}`} />
                  ))}
                </div>
                <span className="text-xs text-[#666] whitespace-nowrap">{pwLabel}</span>
              </div>
              <input
                type={showPw ? "text" : "password"}
                value={confirmPw}
                onChange={(e) => setConfirmPw(e.target.value)}
                className="input-field text-sm mb-1"
                placeholder="Confirm new password"
                autoComplete="new-password"
                required
              />
              {pwMismatch && (
                <p className="text-xs text-[#721c24] mb-2">Passwords don&apos;t match yet.</p>
              )}
              <div className="flex justify-end mt-3">
                <button
                  type="submit"
                  disabled={savingPw || !currentPw || !newPw || !confirmPw}
                  data-pending={savingPw || undefined}
                  className="btn-primary text-sm"
                >
                  {savingPw && <Loader2 className="w-4 h-4 animate-spin" />}
                  Update password
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Name + email row — read-only, admin-managed */}
        <div className="flex items-center gap-3 px-4 py-3.5">
          <span className="w-8 h-8 rounded-lg bg-[#f0f0f0] flex items-center justify-center shrink-0">
            <UserRound className="w-4 h-4 text-[#999]" />
          </span>
          <span className="flex-1 min-w-0">
            <span className="block text-sm font-medium text-[#333]">Full name</span>
            <span className="block text-xs text-[#999] truncate">{me.full_name || "Not set"} · {me.email}</span>
          </span>
          <span className="text-xs text-[#999] shrink-0">Managed by admin</span>
        </div>
      </div>

      {/* ── More ── */}
      <div className="list-card divide-y divide-[#f0f0f0]">
        {/* Install as an app — hidden entirely once running standalone */}
        {typeof window !== "undefined" && !window.matchMedia("(display-mode: standalone)").matches && !installDone && (
          <button
            type="button"
            onClick={handleInstall}
            className="w-full flex items-center gap-3 px-4 py-3.5 hover:bg-[#fafafa] transition-colors text-left"
          >
            <span className="w-8 h-8 rounded-lg bg-[#006633] flex items-center justify-center shrink-0">
              <Download className="w-4 h-4 text-white" />
            </span>
            <span className="flex-1 min-w-0">
              <span className="block text-sm font-medium text-[#333]">Download app</span>
              <span className="block text-xs text-[#999]">Adds OLLIN to your home screen</span>
            </span>
            {installEvent ? (
              <span className="text-xs font-medium text-[#006633] shrink-0">Get</span>
            ) : (
              <span className="text-xs text-[#999] shrink-0">{isIos() ? "via Safari share" : "via browser menu"}</span>
            )}
          </button>
        )}
        <a
          href="/support?from=dashboard"
          className="flex items-center gap-3 px-4 py-3.5 hover:bg-[#fafafa] no-underline transition-colors"
        >
          <span className="w-8 h-8 rounded-lg bg-[#e6f0e8] flex items-center justify-center shrink-0">
            <LifeBuoy className="w-4 h-4 text-[#006633]" />
          </span>
          <span className="flex-1 min-w-0">
            <span className="block text-sm font-medium text-[#333]">Help &amp; support</span>
            <span className="block text-xs text-[#999]">Message your administrator</span>
          </span>
          <ChevronRight className="w-4 h-4 text-[#ccc] shrink-0" />
        </a>
        <button
          onClick={handleLogout}
          className="w-full flex items-center gap-3 px-4 py-3.5 hover:bg-red-50 transition-colors text-left"
        >
          <span className="w-8 h-8 rounded-lg bg-red-50 flex items-center justify-center shrink-0">
            <LogOut className="w-4 h-4 text-red-600" />
          </span>
          <span className="flex-1 min-w-0">
            <span className="block text-sm font-medium text-red-600">Log out</span>
            <span className="block text-xs text-[#999]">End your session on this device</span>
          </span>
        </button>
      </div>

      <p className="text-xs text-[#999] text-center pb-2">
        Email and role are managed by your administrator. Your programme and class year are yours to change.
      </p>
    </div>
  );
}
