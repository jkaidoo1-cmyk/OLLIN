"use client";

import { useEffect, useMemo, useState } from "react";
import { Bell, Building2, CalendarDays, GraduationCap, LifeBuoy, Loader2, RefreshCw, Send, Users, UserRound } from "lucide-react";
import { useToast } from "@/components/ui/toast";
import { statusMessage } from "@/lib/client-errors";
import { isLocalMode } from "@/lib/local";

/**
 * Sends an in-app notification through /api/admin/notifications.
 *
 * Recipients are picked from the same /api/admin/users list the Users tab
 * shows, so the two screens can never disagree about who exists.
 */

const MAX_TITLE = 200;
const MAX_MESSAGE = 2000;
const FILTER_LIMIT = 60;

const TYPES = [
  { value: "system", label: "General" },
  { value: "quiz", label: "Quiz" },
  { value: "result", label: "Results" },
] as const;

type NotifType = (typeof TYPES)[number]["value"];

interface User {
  id: string;
  email: string;
  full_name: string;
  role: string;
  program_id?: string | null;
  current_year?: number | null;
}

interface Programme {
  id: string;
  code?: string;
  name?: string;
  department?: string | null;
}

interface SupportMessage {
  id: string;
  title: string;
  message: string;
  read?: boolean;
  created_at: string;
  sender_id?: string | null;
  sender_email?: string | null;
}

interface SentBatch {
  key: string;
  title: string;
  message: string;
  type: string;
  created_at: string;
  total: number;
  read: number;
  unread: number;
}

type Audience = "all" | "department" | "year" | "class" | "user";

export default function AdminNotificationsPage() {
  const toast = useToast();
  const isLocal = isLocalMode();

  const [users, setUsers] = useState<User[]>([]);
  const [usersError, setUsersError] = useState("");
  const [loadingUsers, setLoadingUsers] = useState(true);

  const [audience, setAudience] = useState<Audience>("all");
  const [programmes, setProgrammes] = useState<Programme[]>([]);
  const [search, setSearch] = useState("");
  const [userId, setUserId] = useState("");
  const [department, setDepartment] = useState("");
  const [yearGroup, setYearGroup] = useState("");
  const [classProgram, setClassProgram] = useState("");
  const [classYear, setClassYear] = useState("");
  const [type, setType] = useState<NotifType>("system");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [supportMsgs, setSupportMsgs] = useState<SupportMessage[]>([]);
  const [loadingSupport, setLoadingSupport] = useState(true);
  const [supportError, setSupportError] = useState("");
  const [sentBatches, setSentBatches] = useState<SentBatch[]>([]);
  const [loadingSent, setLoadingSent] = useState(true);
  const [sentError, setSentError] = useState("");

  const loadSent = async () => {
    setLoadingSent(true);
    try {
      const res = await fetch("/api/admin/notifications");
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || statusMessage(res.status));
      setSentBatches(Array.isArray(data.sent) ? data.sent : []);
      setSentError("");
    } catch (err) {
      setSentError(err instanceof Error ? err.message : "Couldn't load the sent notifications");
    } finally {
      setLoadingSent(false);
    }
  };

  const loadSupport = async () => {
    try {
      const res = await fetch("/api/notifications");
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || statusMessage(res.status));
      setSupportMsgs(
        (data.notifications || []).filter((n: SupportMessage) => n.title?.startsWith("Support:"))
      );
      setSupportError("");
    } catch (err) {
      setSupportError(err instanceof Error ? err.message : "Couldn't load the support messages");
    } finally {
      setLoadingSupport(false);
    }
  };

  useEffect(() => {
    void loadSupport();
    void loadSent();
  }, []);

  useEffect(() => {
    const load = async () => {
      try {
        const res = await fetch("/api/admin/users", {
          headers: isLocal ? { "x-local-mode": "true" } : {},
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || statusMessage(res.status));
        setUsers(data.users || []);
        setUsersError("");
        // Departments come from the programme each account is enrolled in.
        const programRes = await fetch("/api/programs");
        const programData = await programRes.json().catch(() => ({}));
        setProgrammes(Array.isArray(programData.programs) ? programData.programs : []);
      } catch (err) {
        setUsersError(err instanceof Error ? err.message : "Couldn't load the user list");
      } finally {
        setLoadingUsers(false);
      }
    };
    void load();
  }, [isLocal]);

  const matches = useMemo(() => {
    const q = search.toLowerCase().trim();
    const list = q
      ? users.filter(
          (u) =>
            u.email?.toLowerCase().includes(q) ||
            u.full_name?.toLowerCase().includes(q)
        )
      : users;
    return list.slice(0, FILTER_LIMIT);
  }, [users, search]);

  const selected = users.find((u) => u.id === userId);

  /** Programme id → the department that runs it. */
  const departmentOf = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of programmes) {
      map.set(p.id, (p.department || "").trim() || "Other programmes");
    }
    return map;
  }, [programmes]);

  const departments = useMemo(() => {
    const names = new Set<string>();
    for (const p of programmes) names.add((p.department || "").trim() || "Other programmes");
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [programmes]);

  /** Everyone in the chosen category, resolved from the same list shown above. */
  const categoryRecipients = useMemo(() => {
    if (audience === "department") {
      if (!department) return [];
      return users.filter(
        (u) => u.program_id && departmentOf.get(u.program_id) === department
      );
    }
    if (audience === "year") {
      if (!yearGroup) return [];
      return users.filter((u) => String(u.current_year ?? "") === yearGroup);
    }
    if (audience === "class") {
      if (!classProgram || !classYear) return [];
      return users.filter(
        (u) =>
          u.program_id === classProgram && String(u.current_year ?? "") === classYear
      );
    }
    return [];
  }, [audience, department, yearGroup, classProgram, classYear, users, departmentOf]);

  const canSend =
    title.trim().length > 0 &&
    message.trim().length > 0 &&
    (audience === "all" ||
      (audience === "user" ? !!userId : categoryRecipients.length > 0)) &&
    !sending;

  const send = async () => {
    if (!canSend) return;
    setSending(true);
    try {
      const res = await fetch("/api/admin/notifications", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(isLocal ? { "x-local-mode": "true" } : {}),
        },
        body: JSON.stringify({
          title,
          message,
          type,
          audience: audience === "all" || audience === "user" ? audience : "selected",
          user_id: audience === "user" ? userId : undefined,
          user_ids:
            audience === "all" || audience === "user"
              ? undefined
              : categoryRecipients.map((u) => u.id),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || statusMessage(res.status));
      const count = typeof data.sent === "number" ? data.sent : 0;
      toast.success(
        audience === "user"
          ? `Notification sent to ${selected?.full_name || selected?.email || "the user"}`
          : `Notification sent to ${count} ${count === 1 ? "user" : "users"}`
      );
      setTitle("");
      setMessage("");
      void loadSent();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't send the notification");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="max-w-6xl">
      <div className="flex items-center gap-2 mb-1">
        <Bell className="w-5 h-5 text-[#006633]" />
        <h1 className="text-xl font-bold text-[#333]">Notifications</h1>
      </div>
      <p className="text-sm text-[#666] mb-6">
        Send a message to everyone or to one account. It appears under the bell
        in the student dashboard.
      </p>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
      <div className="space-y-6">
      <div className="bg-white border border-[#e0e0e0] rounded-lg p-5 space-y-5">
        {/* Audience */}
        <div>
          <label className="block text-xs font-semibold text-[#666] mb-2">
            Send to
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setAudience("all")}
              className={`chip ${audience === "all" ? "active" : ""}`}
            >
              <Users className="w-3.5 h-3.5" />
              Everyone
            </button>
            <button
              type="button"
              onClick={() => setAudience("department")}
              className={`chip ${audience === "department" ? "active" : ""}`}
            >
              <Building2 className="w-3.5 h-3.5" />
              Department
            </button>
            <button
              type="button"
              onClick={() => setAudience("year")}
              className={`chip ${audience === "year" ? "active" : ""}`}
            >
              <CalendarDays className="w-3.5 h-3.5" />
              Year group
            </button>
            <button
              type="button"
              onClick={() => setAudience("class")}
              className={`chip ${audience === "class" ? "active" : ""}`}
            >
              <GraduationCap className="w-3.5 h-3.5" />
              One class
            </button>
            <button
              type="button"
              onClick={() => setAudience("user")}
              className={`chip ${audience === "user" ? "active" : ""}`}
            >
              <UserRound className="w-3.5 h-3.5" />
              One user
            </button>
          </div>
        </div>

        {/* Category pickers: a whole department, a year group or one class. */}
        {audience === "department" && (
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-[#666]">Department</label>
            <select
              className="input-field"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
            >
              <option value="">Choose a department…</option>
              {departments.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-[#888]">
              {department
                ? `${categoryRecipients.length} ${categoryRecipients.length === 1 ? "student" : "students"} in this department`
                : "Everyone enrolled in a programme under this department."}
            </p>
          </div>
        )}

        {audience === "year" && (
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-[#666]">Year group</label>
            <select
              className="input-field"
              value={yearGroup}
              onChange={(e) => setYearGroup(e.target.value)}
            >
              <option value="">Choose a year…</option>
              {[1, 2, 3, 4, 5, 6].map((y) => (
                <option key={y} value={String(y)}>
                  Year {y}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-[#888]">
              {yearGroup
                ? `${categoryRecipients.length} ${categoryRecipients.length === 1 ? "student" : "students"} in Year ${yearGroup}`
                : "Every student whose class year matches, across all programmes."}
            </p>
          </div>
        )}

        {audience === "class" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-[#666]">Programme</label>
              <select
                className="input-field"
                value={classProgram}
                onChange={(e) => setClassProgram(e.target.value)}
              >
                <option value="">Choose a programme…</option>
                {programmes.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code ? `${p.code} — ${p.name || ""}` : p.name || p.id}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-[#666]">Year</label>
              <select
                className="input-field"
                value={classYear}
                onChange={(e) => setClassYear(e.target.value)}
              >
                <option value="">Choose a year…</option>
                {[1, 2, 3, 4, 5, 6].map((y) => (
                  <option key={y} value={String(y)}>
                    Year {y}
                  </option>
                ))}
              </select>
            </div>
            <p className="text-[11px] text-[#888] sm:col-span-2">
              {classProgram && classYear
                ? `${categoryRecipients.length} ${categoryRecipients.length === 1 ? "student" : "students"} in this class`
                : "One programme, one year — that is one class."}
            </p>
          </div>
        )}

        {/* Recipient picker */}
        {audience === "user" && (
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-[#666]">
              Recipient
            </label>
            {loadingUsers ? (
              <div className="flex items-center gap-2 text-xs text-[#666] py-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Loading users…
              </div>
            ) : usersError ? (
              <p className="text-xs text-red-600">{usersError}</p>
            ) : users.length === 0 ? (
              <p className="text-xs text-[#666]">There are no user accounts yet.</p>
            ) : (
              <>
                <input
                  type="text"
                  className="input-field"
                  placeholder="Search by name or email"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <select
                  className="input-field"
                  value={userId}
                  onChange={(e) => setUserId(e.target.value)}
                >
                  <option value="">Choose a user…</option>
                  {matches.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.full_name || u.email} — {u.email}
                    </option>
                  ))}
                </select>
                {users.length > matches.length && (
                  <p className="text-[11px] text-[#888]">
                    Showing {matches.length} of {users.length}. Narrow the search
                    to find the rest.
                  </p>
                )}
              </>
            )}
          </div>
        )}

        {/* Type */}
        <div>
          <label className="block text-xs font-semibold text-[#666] mb-1.5">
            Type
          </label>
          <select
            className="input-field"
            value={type}
            onChange={(e) => setType(e.target.value as NotifType)}
          >
            {TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </div>

        {/* Title */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs font-semibold text-[#666]">Title</label>
            <span className="text-[11px] text-[#888]">
              {title.length}/{MAX_TITLE}
            </span>
          </div>
          <input
            type="text"
            className="input-field"
            maxLength={MAX_TITLE}
            placeholder="New quiz available"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>

        {/* Message */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs font-semibold text-[#666]">Message</label>
            <span className="text-[11px] text-[#888]">
              {message.length}/{MAX_MESSAGE}
            </span>
          </div>
          <textarea
            className="input-field min-h-[120px] resize-y"
            maxLength={MAX_MESSAGE}
            placeholder="Your Cell Biology test reopens on Monday. Finish it before 6 pm."
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
        </div>

        <div className="flex items-center justify-between gap-3 pt-1">
          <p className="text-[11px] text-[#888] leading-relaxed">
            {audience === "all"
              ? "Everyone with an account receives this once."
              : audience === "user"
                ? selected
                  ? `Only ${selected.full_name || selected.email} receives this.`
                  : "Choose a recipient to continue."
                : categoryRecipients.length > 0
                  ? `${categoryRecipients.length} ${categoryRecipients.length === 1 ? "person" : "people"} in this group receive this.`
                  : "Choose a group to continue."}
          </p>
          <button
            type="button"
            onClick={send}
            disabled={!canSend}
            className="flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded bg-[#006633] text-white hover:bg-[#005528] transition-colors disabled:opacity-50 disabled:cursor-not-allowed min-h-[40px] shrink-0"
          >
            {sending ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
            {sending ? "Sending…" : "Send"}
          </button>
        </div>
      </div>

      {/* Sent notifications: one entry per send, with read / total recipients. */}
      <div className="bg-white border border-[#e0e0e0] rounded-lg">
        <div className="px-4 py-3 border-b border-[#e0e0e0] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Send className="w-4 h-4 text-[#006633]" />
            <h2 className="text-sm font-semibold text-[#333]">Sent notifications</h2>
          </div>
          <button
            type="button"
            onClick={() => void loadSent()}
            disabled={loadingSent}
            className="flex items-center gap-1 text-xs font-medium text-[#006633] hover:underline disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingSent ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
        {loadingSent && sentBatches.length === 0 ? (
          <div className="px-4 py-6 flex items-center gap-2 text-sm text-[#666]">
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading sent notifications…
          </div>
        ) : sentError ? (
          <div className="px-4 py-6 text-sm text-red-600">{sentError}</div>
        ) : sentBatches.length === 0 ? (
          <div className="px-4 py-6 text-sm text-[#999]">You have not sent a notification yet.</div>
        ) : (
          <div className="divide-y divide-[#e0e0e0]">
            {sentBatches.map((b) => {
              const allRead = b.total > 0 && b.read >= b.total;
              return (
                <div key={b.key} className="px-4 py-3 flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-[#333] break-words">{b.title}</p>
                    <p className="text-sm text-[#666] mt-0.5 whitespace-pre-line break-words">
                      {b.message.length > 140 ? `${b.message.slice(0, 140)}…` : b.message}
                    </p>
                    <p className="text-xs text-[#999] mt-1">
                      {new Date(b.created_at).toLocaleString()}
                    </p>
                  </div>
                  <span
                    className={`text-xs font-semibold px-2 py-1 rounded-full border whitespace-nowrap flex-shrink-0 ${
                      allRead
                        ? "text-green-700 bg-green-50 border-green-200"
                        : b.read > 0
                          ? "text-amber-700 bg-amber-50 border-amber-200"
                          : "text-[#666] bg-[#f5f5f5] border-[#e0e0e0]"
                    }`}
                    title={`${b.read} of ${b.total} users have seen this`}
                  >
                    {b.read}/{b.total} seen
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
      </div>

      {/* Help & support: messages sent from the student help desk. */}
      <div className="bg-white border border-[#e0e0e0] rounded-lg">
        <div className="px-4 py-3 border-b border-[#e0e0e0] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <LifeBuoy className="w-4 h-4 text-green-600" />
            <h2 className="text-sm font-semibold text-[#333]">Help &amp; support</h2>
          </div>
          {supportMsgs.some((n) => !n.read) && (
            <span className="badge badge-warning">
              {supportMsgs.filter((n) => !n.read).length} new
            </span>
          )}
        </div>
        {loadingSupport ? (
          <div className="px-4 py-6 flex items-center gap-2 text-sm text-[#666]">
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading support messages…
          </div>
        ) : supportError ? (
          <div className="px-4 py-6 text-sm text-red-600">{supportError}</div>
        ) : supportMsgs.length === 0 ? (
          <div className="px-4 py-6 text-sm text-[#999]">No support messages yet.</div>
        ) : (
          <div className="divide-y divide-[#e0e0e0]">
            {supportMsgs.map((n) => (
              <SupportMessageCard key={n.id} msg={n} onReplied={loadSupport} />
            ))}
          </div>
        )}
      </div>
      </div>
    </div>
  );
}

/** One support message with an inline reply box (admin notifications page). */
function SupportMessageCard({ msg, onReplied }: { msg: SupportMessage; onReplied: () => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const senderKnown = !!(msg.sender_id || msg.sender_email);

  const send = async () => {
    if (!text.trim() || sending) return;
    setSending(true);
    setNote(null);
    try {
      const res = await fetch("/api/support/reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notification_id: msg.id, reply: text.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) {
        setNote(data.delivered === "in_app" ? "Reply delivered to the student's notifications." : null);
        setText("");
        setOpen(false);
        onReplied();
      } else if (data.contact) {
        setNote(`No in-app account to notify — contact them at ${data.contact}`);
      } else {
        setNote(data.error || "Could not send the reply.");
      }
    } catch {
      setNote("Could not send the reply.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className={`px-4 py-3 ${msg.read ? "" : "bg-green-50/40"}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className={`text-sm ${msg.read ? "text-[#333]" : "font-semibold text-[#333]"}`}>
            {msg.title.replace(/^Support:\s*/, "")}
          </p>
          <p className="text-sm text-[#666] whitespace-pre-line mt-0.5">{msg.message}</p>
          <p className="text-xs text-[#999] mt-1">
            {new Date(msg.created_at).toLocaleString()}
            {senderKnown ? " · can reply in-app" : " · guest — reply via their contact"}
          </p>
          {note && <p className="text-xs text-green-700 bg-green-50 border border-green-100 rounded px-2 py-1 mt-1.5">{note}</p>}
          {open && (
            <div className="mt-2 flex flex-col gap-1.5">
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Write your reply… (delivered to the student's notifications)"
                rows={3}
                className="input-field text-sm resize-y"
                autoFocus
              />
              <div className="flex gap-2">
                <button
                  onClick={send}
                  disabled={sending || !text.trim()}
                  className="px-3 py-1.5 bg-green-600 text-white text-xs font-medium rounded hover:bg-green-700 disabled:opacity-50 transition-colors"
                >
                  {sending ? "Sending…" : "Send reply"}
                </button>
                <button
                  onClick={() => setOpen(false)}
                  className="px-3 py-1.5 border border-[#e0e0e0] text-xs rounded text-[#666] hover:border-[#ccc]"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
        <button
          onClick={() => setOpen((v) => !v)}
          className="px-2.5 py-1.5 border border-[#e0e0e0] text-[#333] text-xs rounded hover:border-green-400 transition-colors flex items-center gap-1 flex-shrink-0"
          title={senderKnown ? "Reply in-app" : "This guest left no account — reply via contact info"}
        >
          Reply
        </button>
      </div>
    </div>
  );
}
