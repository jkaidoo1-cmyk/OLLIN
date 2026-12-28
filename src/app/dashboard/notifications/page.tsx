"use client";

import { useEffect, useState } from "react";
import {
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  deleteNotification,
  clearAllNotifications,
  Notification,
} from "@/lib/local";
import { useResource } from "@/lib/prefetch";
import { Bell, Trash2, X } from "lucide-react";
import { SkeletonPanel } from "@/components/Skeleton";

export default function NotificationsPage() {
  // First paint reads the warmed cache; the "notifications-updated" event
  // (marks, deletes, admin replies) re-fetches fresh.
  const { data: warmed, loading: warmLoading, reload } = useResource("notifications", getNotifications);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    if (warmLoading) return;
    queueMicrotask(() => {
      setNotifications(warmed || []);
      setLoading(false);
    });
  }, [warmed, warmLoading]);

  useEffect(() => {
    window.addEventListener("notifications-updated", reload);
    return () => window.removeEventListener("notifications-updated", reload);
  }, [reload]);

  const markAllRead = async () => {
    await markAllNotificationsRead();
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  const openNotification = async (notif: Notification) => {
    setOpenId(notif.id);
    // Opening it counts as reading it, so the dot on the bell clears.
    if (!notif.read) {
      setNotifications((prev) =>
        prev.map((n) => (n.id === notif.id ? { ...n, read: true } : n))
      );
      await markNotificationRead(notif.id);
    }
  };

  const handleDelete = async (id: string) => {
    await deleteNotification(id);
    setNotifications((prev) => prev.filter((n) => n.id !== id));
    if (openId === id) setOpenId(null);
  };

  const handleClearAll = async () => {
    await clearAllNotifications();
    setNotifications([]);
    setOpenId(null);
  };

  const openNotif = notifications.find((n) => n.id === openId) || null;




  return (
    <div className="pt-2">
      <div className="mb-5">
        <h1 className="greeting">Notifications</h1>
        <p className="greeting-sub">Updates on your quizzes and results.</p>
      </div>
      {notifications.length > 0 && (
        <div className="flex items-center gap-3 mb-4">
          {notifications.some((n) => !n.read) && (
            <button onClick={markAllRead} className="chip">
              Mark all read
            </button>
          )}
          <button onClick={handleClearAll} className="chip">
            Clear all
          </button>
        </div>
      )}

      {loading ? (
        <SkeletonPanel rows={3} />
      ) : notifications.length === 0 ? (
        <div className="app-card py-12 text-center">
          <span className="tile-icon mx-auto mb-3">
            <Bell className="w-5 h-5" />
          </span>
          <p className="text-sm font-bold text-[var(--ink)]">No notifications yet</p>
          <p className="text-xs text-[var(--ink-muted)] mt-1">New quiz and result updates show up here.</p>
        </div>
      ) : (
        <div className="list-card">
          <div className="divide-y divide-[#e0e0e0]">
            {notifications.map((notif) => {
              return (
                <div
                  key={notif.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => void openNotification(notif)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      void openNotification(notif);
                    }
                  }}
                  className={`px-4 py-3.5 flex items-start gap-3 cursor-pointer hover:bg-[#f6faf6] ${
                    !notif.read ? "bg-[#f8fdf8]" : ""
                  }`}
                >
                  <img
                    src="/notification-avatar.webp"
                    alt=""
                    width={40}
                    height={40}
                    className="w-10 h-10 rounded-full object-contain flex-shrink-0 mt-0.5 bg-white"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className={`text-sm font-medium text-[#333] ${!notif.read ? "font-semibold" : ""}`}>
                        {notif.title}
                      </p>
                      {!notif.read && (
                        <span className="w-2 h-2 rounded-full bg-[#006633] flex-shrink-0" />
                      )}
                    </div>
                    <p className="text-sm text-[#666] mt-0.5">{notif.message}</p>
                    <p className="text-xs text-[#999] mt-1">
                      {new Date(notif.created_at).toLocaleString()}
                    </p>
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleDelete(notif.id);
                    }}
                    className="p-1 rounded hover:bg-red-50 text-[#999] hover:text-red-500 transition-colors flex-shrink-0"
                    title="Delete notification"
                    aria-label="Delete notification"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {openNotif && (
        <div
          className="fixed inset-0 z-[100] bg-black/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={openNotif.title}
          onClick={() => setOpenId(null)}
        >
          <div
            className="bg-white rounded-lg w-full max-w-lg max-h-[85vh] overflow-y-auto shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 px-4 py-3 border-b border-[#e0e0e0]">
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-[#333] break-words">
                  {openNotif.title}
                </h2>
                <p className="text-xs text-[#999] mt-0.5">
                  {new Date(openNotif.created_at).toLocaleString()}
                </p>
              </div>
              <button
                onClick={() => setOpenId(null)}
                className="p-1 rounded hover:bg-black/5 text-[#666] flex-shrink-0"
                aria-label="Close notification"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="px-4 py-4 text-sm text-[#444] whitespace-pre-line break-words">
              {openNotif.message}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
