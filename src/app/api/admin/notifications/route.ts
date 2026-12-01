import { NextRequest, NextResponse } from "next/server";
import { getSessionAdmin } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/server";
import { readNotifsFile, writeNotifsFile } from "@/app/api/notifications/route";
import { readLocalUsers } from "@/lib/local-users-store";
import { recordAdminAction } from "@/lib/audit";

/**
 * POST /api/admin/notifications — send an in-app notification (admin only).
 *
 * Body: { title, message, type?, audience: "all" | "user", user_id? }
 *
 * Recipients live in two stores, same split as /api/notifications: uuid
 * accounts have rows in Supabase, seeded / file-mode accounts ("demo-001")
 * only exist in the local users file. A fan-out therefore writes to both.
 *
 * The student-facing POST is deliberately not reused: it accepts any caller
 * and lets them name recipients, which must never send a message *as* the
 * administration.
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TYPES = ["quiz", "result", "system"] as const;
const MAX_TITLE = 200;
const MAX_MESSAGE = 2000;
const INSERT_CHUNK = 500;

export async function POST(request: NextRequest) {
  const admin = await getSessionAdmin(request);
  if (!admin) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
    }

    const title = String(body.title ?? "").trim().slice(0, MAX_TITLE);
    const message = String(body.message ?? "").trim().slice(0, MAX_MESSAGE);
    const type = TYPES.includes(body.type) ? body.type : "system";
    const audience = body.audience === "user" ? "user" : "all";
    const targetId = body.user_id ? String(body.user_id).trim() : "";

    if (!title) {
      return NextResponse.json({ error: "A title is required" }, { status: 400 });
    }
    if (!message) {
      return NextResponse.json({ error: "A message is required" }, { status: 400 });
    }
    if (audience === "user" && !targetId) {
      return NextResponse.json({ error: "Choose who should receive this" }, { status: 400 });
    }

    const adminClient = await createAdminClient();
    const localUsers = readLocalUsers();

    let uuidRecipients: string[] = [];
    let fileRecipients: string[] = [];

    if (audience === "user") {
      if (UUID_RE.test(targetId)) uuidRecipients = [targetId];
      else {
        const known = localUsers.some((u: { id: string }) => u.id === targetId);
        if (!known) {
          return NextResponse.json({ error: "That user no longer exists" }, { status: 404 });
        }
        fileRecipients = [targetId];
      }
    } else {
      if (adminClient) {
        const { data, error } = await adminClient.from("profiles").select("id");
        if (error) {
          console.error("[admin.notifications] could not list recipients:", error.message);
          return NextResponse.json(
            { error: "Couldn't load the recipient list. Try again shortly." },
            { status: 503 }
          );
        }
        uuidRecipients = (data || [])
          .map((row: { id?: string }) => row.id)
          .filter((id: string | undefined): id is string => !!id && UUID_RE.test(id));
      }
      fileRecipients = localUsers
        .map((u: { id: string }) => u.id)
        .filter((id) => !!id && !UUID_RE.test(id));
    }

    if (uuidRecipients.length === 0 && fileRecipients.length === 0) {
      return NextResponse.json({ error: "There are no users to notify yet" }, { status: 404 });
    }

    let sent = 0;

    if (uuidRecipients.length > 0) {
      if (!adminClient) {
        return NextResponse.json(
          { error: "No database is connected right now, so nothing was sent." },
          { status: 503 }
        );
      }
      for (let i = 0; i < uuidRecipients.length; i += INSERT_CHUNK) {
        const rows = uuidRecipients.slice(i, i + INSERT_CHUNK).map((user_id) => ({
          user_id,
          title,
          message,
          type,
        }));
        const { error } = await adminClient.from("notifications").insert(rows);
        if (error) {
          console.error("[admin.notifications] insert failed:", error.message);
          return NextResponse.json(
            {
              error:
                sent > 0
                  ? `Sent to ${sent} users, then delivery failed. Try again for the rest.`
                  : "Couldn't deliver the notification. Try again shortly.",
              sent,
            },
            { status: 502 }
          );
        }
        sent += rows.length;
      }
    }

    if (fileRecipients.length > 0) {
      const now = new Date().toISOString();
      const notifs = readNotifsFile();
      for (const user_id of fileRecipients) {
        notifs.unshift({
          id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          user_id,
          title,
          message,
          type,
          read: false,
          created_at: now,
        });
        sent += 1;
      }
      writeNotifsFile(notifs);
    }

    await recordAdminAction(
      request,
      admin,
      "notification.send",
      "notification",
      null,
      `Sent "${title}" to ${audience === "user" ? `user ${targetId}` : "all users"} (${sent})`
    );

    return NextResponse.json({ ok: true, sent, audience });
  } catch (error) {
    console.error("[admin.notifications]", error);
    return NextResponse.json({ error: "Couldn't send the notification." }, { status: 500 });
  }
}
