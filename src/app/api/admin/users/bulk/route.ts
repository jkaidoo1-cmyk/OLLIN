import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { updateLocalUsers, hashPassword } from "@/lib/local-users-store";
import { getSessionAdmin } from "@/lib/session";
import { recordAdminAction } from "@/lib/audit";

/**
 * POST /api/admin/users/bulk — create many accounts at once from CSV text.
 *
 * Accepted row format (header optional, detected by presence of "email"):
 *   email, full name, role, program, year, password
 * e.g.
 *   j.kusi@univ.edu,Kwame Kusi,student,BSc CS,2,S3curePass!
 *
 * Program may be a program id OR its code (e.g. "BSc CS"); resolved server-side.
 * Password is optional — a random one is generated when omitted.
 * Existing emails are skipped (reported in the response, not an error).
 */

interface BulkResult {
  created: Array<{ email: string; full_name: string; role: string; temp_password?: string }>;
  skipped: Array<{ email: string; reason: string }>;
}

function parseCsv(text: string): string[][] {
  // Minimal CSV parser: handles quoted fields with embedded commas.
  const rows: string[][] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const fields: string[] = [];
    let cur = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inQuotes) {
        if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
        else if (ch === '"') inQuotes = false;
        else cur += ch;
      } else if (ch === '"') inQuotes = true;
      else if (ch === ",") { fields.push(cur.trim()); cur = ""; }
      else cur += ch;
    }
    fields.push(cur.trim());
    rows.push(fields);
  }
  return rows;
}

function randomPassword(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#$%";
  let out = "";
  const bytes = randomBytes(12);
  for (const b of bytes) out += chars[b % chars.length];
  return out;
}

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
    const csv = typeof body.csv === "string" ? body.csv : "";
    if (!csv.trim()) {
      return NextResponse.json({ error: "CSV content is required" }, { status: 400 });
    }
    // Hard input caps: the CSV is parsed line-by-line and each row hits the
    // users file — bound the payload so one request can't wedge the store.
    if (csv.length > 1_000_000) {
      return NextResponse.json(
        { error: "CSV is too large — split the import into batches (max ~1MB)." },
        { status: 422 }
      );
    }
    const MAX_ROWS = 2000;

    let rows = parseCsv(csv);
    if (rows.length === 0) {
      return NextResponse.json({ error: "No rows found in CSV" }, { status: 400 });
    }

    // Drop a header row if the first line mentions "email"
    if (rows[0].some((c) => c.toLowerCase().includes("email"))) {
      rows = rows.slice(1);
    }
    if (rows.length > MAX_ROWS) {
      return NextResponse.json(
        { error: `Too many rows (${rows.length}) — import at most ${MAX_ROWS} accounts per batch.` },
        { status: 422 }
      );
    }

    // Resolve program codes → ids once
    const programMap = new Map<string, string>();
    try {
      const { readFileSync, existsSync } = await import("fs");
      const { join } = await import("path");
      const p = join(process.cwd(), ".ollin-programs.json");
      if (existsSync(p)) {
        for (const prog of JSON.parse(readFileSync(p, "utf-8"))) {
          if (prog?.id) {
            programMap.set(String(prog.id).toLowerCase(), prog.id);
            if (prog?.code) programMap.set(String(prog.code).toLowerCase(), prog.id);
          }
        }
      }
    } catch { /* program resolution optional */ }

    // Supabase program lookup when configured
    try {
      const { createAdminClient } = await import("@/lib/supabase/server");
      const sb = await createAdminClient();
      if (sb) {
        const { data } = await sb.from("programs").select("id, code");
        for (const prog of data || []) {
          programMap.set(String(prog.id).toLowerCase(), prog.id);
          if (prog?.code) programMap.set(String(prog.code).toLowerCase(), prog.id);
        }
      }
    } catch { /* ignore */ }

    const result: BulkResult = { created: [], skipped: [] };
    // Locked update: add all new accounts in one step, so accounts created at
    // the same time (a signup, another import) are kept.
    const saved = updateLocalUsers((users) => {
    const takenEmails = new Set(users.map((u) => String(u.email).toLowerCase()));

    for (const row of rows) {
      const [email, fullName, roleRaw, programRaw, yearRaw, passwordRaw] = row;
      const cleanEmail = String(email || "").toLowerCase().trim();
      if (!cleanEmail || !cleanEmail.includes("@")) {
        if (email) result.skipped.push({ email: String(email), reason: "Invalid email" });
        continue;
      }
      if (takenEmails.has(cleanEmail)) {
        result.skipped.push({ email: cleanEmail, reason: "Account already exists" });
        continue;
      }

      const role: "admin" | "student" =
        String(roleRaw || "").toLowerCase() === "admin" ? "admin" : "student";
      const programId = programRaw
        ? programMap.get(String(programRaw).toLowerCase()) || null
        : null;
      const year = yearRaw ? Math.min(8, Math.max(1, parseInt(String(yearRaw), 10) || 1)) : role === "admin" ? undefined : 1;
      const password = passwordRaw && String(passwordRaw).length >= 6 ? String(passwordRaw) : randomPassword();

      const newUser = {
        id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        email: cleanEmail,
        full_name: fullName || cleanEmail.split("@")[0],
        role,
        password_hash: hashPassword(password),
        program_id: programId,
        current_year: year,
        created_at: new Date().toISOString(),
      };
      users.push(newUser);
      takenEmails.add(cleanEmail);
      result.created.push({
        email: cleanEmail,
        full_name: newUser.full_name,
        role,
        temp_password: password,
      });
    }
      return users;
    });

    if (result.created.length > 0) {
      if (!saved) {
        return NextResponse.json(
          {
            error:
              "Could not save the imported accounts — this deployment has no writable storage (and Supabase is not connected). Nothing was imported. Connect Supabase in Settings → Environment Variables to enable persistent imports.",
            not_persisted: true,
            would_create: result.created,
          },
          { status: 507 }
        );
      }
    }

    await recordAdminAction(
      request,
      admin,
      "user.bulk_import",
      "user",
      null,
      `Bulk imported ${result.created.length} account(s), skipped ${result.skipped.length}`
    );

    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Bulk import failed" },
      { status: 500 }
    );
  }
}
