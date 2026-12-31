import { NextRequest, NextResponse } from "next/server";
import { readFileSync, existsSync } from "fs";
import { join } from "path";
import { writeJsonFileSafe, updateJsonFile } from "@/lib/safe-json-file";
import { getSessionUser } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/server";

/**
 * Server-backed notifications.
 *
 * Replaces the localStorage-only notification store. Works in both backends:
 *   - Supabase configured → persists to the public.notifications table
 *   - File mode           → per-user JSON file keyed by user id
 *
 * Only GET (list own), PATCH (mark read), POST (create — session-authed), and
 * DELETE (remove own) are supported. Admin bulk-notify flows through POST
 * with explicit recipient resolution.
 */

const NOTIFS_PATH = () => join(process.cwd(), ".ollin-notifications.json");

// Built-in and imported accounts keep string ids ("admin-001", "demo-001")
// while the notifications table keys on a uuid. Querying Postgres with the
// former raises "invalid input syntax for type uuid", which surfaced as a 500
// on the bell for exactly those accounts.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (value: string) => UUID_RE.test(value);

interface StoredNotification {
  id: string;
  user_id: string;
  title: string;
  message: string;
  type: "quiz" | "result" | "system";
  read: boolean;
  created_at: string;
  /** Support-message sender identity (optional) — routes admin replies in-app. */
  sender_id?: string | null;
  sender_email?: string | null;
  sender_name?: string;
}

export function readNotifsFile(): StoredNotification[] {
  try {
    const path = NOTIFS_PATH();
    if (existsSync(path)) {
      return JSON.parse(readFileSync(path, "utf-8"));
    }
  } catch { /* ignore */ }
  return [];
}

export function writeNotifsFile(notifs: StoredNotification[]) {
  try {
    writeJsonFileSafe(NOTIFS_PATH(), notifs);
  } catch { /* read-only fs (Vercel) — Supabase is the persistent store */ }
}

/** Locked read-modify-write of the notifications file, so two saves at once do not drop each other's changes. */
export function updateNotifsFile(
  mutate: (notifs: StoredNotification[]) => StoredNotification[]
): boolean {
  try {
    updateJsonFile(NOTIFS_PATH(), [], mutate);
    return true;
  } catch {
    return false; // read-only fs or damaged file
  }
}

async function notifySupabase(
  userIds: string[],
  n: { title: string; message: string; type: string }
): Promise<boolean> {
  const admin = await createAdminClient();
  if (!admin) return false;
  const rows = userIds.map((user_id) => ({
    user_id,
    title: n.title,
    message: n.message,
    type: n.type,
  }));
  const { error } = await admin.from("notifications").insert(rows);
  return !error;
}

// GET — list the current user's notifications
export async function GET(request: NextRequest) {
  const session = await getSessionUser(request);
  if (!session) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }
  try {
    const admin = await createAdminClient();
    if (admin && isUuid(session.id)) {
      const { data, error } = await admin
        .from("notifications")
        .select("*")
        .eq("user_id", session.id)
        .order("created_at", { ascending: false });
      if (error) throw new Error(error.message);
      return NextResponse.json({ notifications: data || [] });
    }
    const mine = readNotifsFile()
      .filter((n) => n.user_id === session.id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    return NextResponse.json({ notifications: mine });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to load notifications" },
      { status: 500 }
    );
  }
}

// POST — create notifications (session-authed; used by quiz/attempt flows)
export async function POST(request: NextRequest) {
  const session = await getSessionUser(request);
  if (!session) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }
  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
    }
    const title = String(body.title || "").slice(0, 200).trim();
    const message = String(body.message || "").slice(0, 2000).trim();
    const type = ["quiz", "result", "system"].includes(body.type) ? body.type : "system";
    // Recipients are the caller, and only the caller — unless an admin asks
    // for others. The endpoint used to deliver to any id in the body, so any
    // signed-in student could (a) write notifications into another account
    // and (b) have them read as an official system message.
    const MAX_RECIPIENTS = 100;
    const requested: string[] = (
      Array.isArray(body.user_ids)
        ? body.user_ids.map(String)
        : body.user_id
          ? [String(body.user_id)]
          : []
    ).slice(0, MAX_RECIPIENTS);
    const forSomeoneElse = requested.some((id) => id !== session.id);
    if (forSomeoneElse && session.role !== "admin") {
      return NextResponse.json(
        { error: "You can only send notifications to yourself" },
        { status: 403 }
      );
    }
    const userIds: string[] = requested.length > 0 ? Array.from(new Set(requested)) : [session.id];

    if (!title) {
      return NextResponse.json({ error: "Title is required" }, { status: 400 });
    }

    // Recipients with a uuid live in Supabase; string-id accounts have no row
    // there, so they are delivered to the file store instead.
    const uuidIds = userIds.filter(isUuid);
    const fileIds = userIds.filter((id) => !isUuid(id));
    const ok = uuidIds.length ? await notifySupabase(uuidIds, { title, message, type }) : false;
    if (ok && fileIds.length === 0) return NextResponse.json({ message: "Notification sent" });

    // File mode (also receives the string-id recipients of a mixed fan-out)
    updateNotifsFile((notifs) => {
      for (const user_id of ok ? fileIds : userIds) {
        notifs.unshift({
          id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          user_id,
          title,
          message,
          type,
          read: false,
          created_at: new Date().toISOString(),
        });
      }
      return notifs;
    });
    return NextResponse.json({ message: "Notification sent" });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to send notification" },
      { status: 500 }
    );
  }
}

// PATCH — mark all (or one) of the current user's notifications read
export async function PATCH(request: NextRequest) {
  const session = await getSessionUser(request);
  if (!session) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }
  try {
    const body = await request.json().catch(() => ({}));
    const id = body.id ? String(body.id) : null;

    const admin = await createAdminClient();
    if (admin && isUuid(session.id)) {
      let query = admin.from("notifications").update({ read: true }).eq("user_id", session.id);
      if (id) query = query.eq("id", id);
      const { error } = await query;
      if (error) throw new Error(error.message);
      return NextResponse.json({ message: "Marked read" });
    }

    updateNotifsFile((notifs) => {
      for (const n of notifs) {
        if (n.user_id === session.id && (!id || n.id === id)) n.read = true;
      }
      return notifs;
    });
    return NextResponse.json({ message: "Marked read" });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to update" },
      { status: 500 }
    );
  }
}

// DELETE — remove one or all of the current user's notifications
export async function DELETE(request: NextRequest) {
  const session = await getSessionUser(request);
  if (!session) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    const all = searchParams.get("all") === "true";
    // A delete must name one notification or ask for all of them. Without
    // this guard a missing id skipped the filter and wiped every notification.
    if (!all && !id) {
      return NextResponse.json({ error: "Notification id is required" }, { status: 400 });
    }

    const admin = await createAdminClient();
    if (admin && isUuid(session.id)) {
      let query = admin.from("notifications").delete().eq("user_id", session.id);
      if (!all && id) query = query.eq("id", id);
      const { error } = await query;
      if (error) throw new Error(error.message);
      return NextResponse.json({ message: "Deleted" });
    }

    updateNotifsFile((notifs) =>
      notifs.filter((n) => {
        if (n.user_id !== session.id) return true;
        if (all) return false;
        return n.id !== id;
      })
    );
    return NextResponse.json({ message: "Deleted" });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to delete" },
      { status: 500 }
    );
  }
}
