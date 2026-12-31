import { NextRequest, NextResponse } from "next/server";
import { getSessionAdmin } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/server";
import { readNotifsFile, updateNotifsFile } from "@/app/api/notifications/route";
import { readLocalUsers } from "@/lib/local-users-store";
import { recordAdminAction } from "@/lib/audit";

/**
 * POST /api/admin/notifications — send an in-app notification (admin only).
 *
 * Body: { title, message, type?, audience: "all" | "user" | "selected",
 *         user_id?, user_ids? }
 *
 * "selected" carries the ids an admin picked by category (a department, a year
 * group or one class) — the page resolves the category against the same user
 * list it shows, so the send never re-derives a different audience.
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
/** A whole faculty, year group or class can be larger than a demo cohort. */
const MAX_RECIPIENTS = 5000;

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
    const targetId = body.user_id ? String(body.user_id).trim() : "";
    const requestedIds: string[] = Array.isArray(body.user_ids)
      ? Array.from(
          new Set(
            (body.user_ids as unknown[])
              .map((v) => String(v || "").trim())
              .filter((v): v is string => v.length > 0)
          )
        )
      : [];
    if (requestedIds.length > MAX_RECIPIENTS) {
      return NextResponse.json(
        { error: `That is ${requestedIds.length} people; one send can reach ${MAX_RECIPIENTS}.` },
        { status: 413 }
      );
    }
    const audience =
      body.audience === "user"
        ? "user"
        : body.audience === "selected" || requestedIds.length > 0
          ? "selected"
          : "all";

    if (!title) {
      return NextResponse.json({ error: "A title is required" }, { status: 400 });
    }
    if (!message) {
      return NextResponse.json({ error: "A message is required" }, { status: 400 });
    }
    if (audience === "user" && !targetId) {
      return NextResponse.json({ error: "Choose who should receive this" }, { status: 400 });
    }
    if (audience === "selected" && requestedIds.length === 0) {
      return NextResponse.json(
        { error: "Nobody matches that group — pick another one" },
        { status: 400 }
      );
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
    } else if (audience === "selected") {
      // The ids come from the admin's own user list; each one still has to be
      // resolved against the store it belongs to, and unknown ids are dropped.
      const knownFileIds = new Set(localUsers.map((u: { id: string }) => u.id));
      uuidRecipients = requestedIds.filter((id) => UUID_RE.test(id));
      fileRecipients = requestedIds.filter((id) => !UUID_RE.test(id) && knownFileIds.has(id));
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
    // One timestamp for the whole fan-out, so every recipient row of this send
    // groups into one entry in the admin "Sent notifications" list.
    const now = new Date().toISOString();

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
          created_at: now,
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
      updateNotifsFile((notifs) => {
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
        return notifs;
      });
    }

    await recordAdminAction(
      request,
      admin,
      "notification.send",
      "notification",
      null,
      `Sent "${title}" to ${
        audience === "user"
          ? `user ${targetId}`
          : audience === "selected"
            ? `${audience === "selected" ? requestedIds.length : 0} selected user(s)`
            : "all users"
      } (${sent})`
    );

    return NextResponse.json({ ok: true, sent, audience });
  } catch (error) {
    console.error("[admin.notifications]", error);
    return NextResponse.json({ error: "Couldn't send the notification." }, { status: 500 });
  }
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

/** Support threads and the automatic quiz note are not admin sends. */
const isAdminSend = (title: string) =>
  !!title &&
  !title.startsWith("Support:") &&
  !title.startsWith("Re: Support:") &&
  title !== "Quiz published";

/**
 * GET /api/admin/notifications — the admin's sent notifications, one entry per
 * send, with how many recipients have read each one (read / total).
 */
export async function GET(request: NextRequest) {
  const admin = await getSessionAdmin(request);
  if (!admin) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }
  try {
    type Row = { title: string; message: string; type: string; read: boolean; created_at: string };
    const rows: Row[] = [];
    const client = await createAdminClient();
    if (client) {
      const PAGE = 1000;
      for (let from = 0; from < 200_000; from += PAGE) {
        const { data, error } = await client
          .from("notifications")
          .select("title,message,type,read,created_at")
          .order("created_at", { ascending: false })
          .range(from, from + PAGE - 1);
        if (error) {
          console.error("[admin.notifications] could not list sent:", error.message);
          break;
        }
        const page = (data || []) as Row[];
        rows.push(...page);
        if (page.length < PAGE) break;
      }
    }
    for (const n of readNotifsFile()) {
      rows.push({
        title: n.title,
        message: n.message,
        type: n.type,
        read: !!n.read,
        created_at: n.created_at,
      });
    }

    const groups = new Map<string, SentBatch>();
    for (const r of rows) {
      if (!isAdminSend(r.title)) continue;
      const at = new Date(r.created_at).getTime();
      if (Number.isNaN(at)) continue;
      // Recipients of one send share the title, message, type and timestamp.
      const key = `${at}|${r.title}|${r.message}|${r.type}`;
      const g = groups.get(key);
      if (g) {
        g.total += 1;
        if (r.read) g.read += 1;
      } else {
        groups.set(key, {
          key,
          title: r.title,
          message: r.message,
          type: r.type,
          created_at: new Date(at).toISOString(),
          total: 1,
          read: r.read ? 1 : 0,
          unread: 0,
        });
      }
    }
    const sent = [...groups.values()]
      .map((g) => ({ ...g, unread: g.total - g.read }))
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, 50);
    return NextResponse.json({ sent });
  } catch {
    return NextResponse.json({ error: "Couldn't load the sent notifications." }, { status: 500 });
  }
}
