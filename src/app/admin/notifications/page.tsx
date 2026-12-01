"use client";

import { useEffect, useMemo, useState } from "react";
import { Bell, Loader2, Send, Users, UserRound } from "lucide-react";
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
}

export default function AdminNotificationsPage() {
  const toast = useToast();
  const isLocal = isLocalMode();

  const [users, setUsers] = useState<User[]>([]);
  const [usersError, setUsersError] = useState("");
  const [loadingUsers, setLoadingUsers] = useState(true);

  const [audience, setAudience] = useState<"all" | "user">("all");
  const [search, setSearch] = useState("");
  const [userId, setUserId] = useState("");
  const [type, setType] = useState<NotifType>("system");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);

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

  const canSend =
    title.trim().length > 0 &&
    message.trim().length > 0 &&
    (audience === "all" || !!userId) &&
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
          audience,
          user_id: audience === "user" ? userId : undefined,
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
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't send the notification");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="max-w-2xl">
      <div className="flex items-center gap-2 mb-1">
        <Bell className="w-5 h-5 text-[#006633]" />
        <h1 className="text-xl font-bold text-[#333]">Notifications</h1>
      </div>
      <p className="text-sm text-[#666] mb-6">
        Send a message to everyone or to one account. It appears under the bell
        in the student dashboard.
      </p>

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
              onClick={() => setAudience("user")}
              className={`chip ${audience === "user" ? "active" : ""}`}
            >
              <UserRound className="w-3.5 h-3.5" />
              One user
            </button>
          </div>
        </div>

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
              : selected
                ? `Only ${selected.full_name || selected.email} receives this.`
                : "Choose a recipient to continue."}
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
    </div>
  );
}
