import { NextRequest, NextResponse } from "next/server";
import { existsSync } from "fs";
import { updateJsonFile } from "@/lib/safe-json-file";
import { join } from "path";
import {
  readLocalUsers,
  updateLocalUsers,
  publicUser,
  type StoredLocalUser,
} from "@/lib/local-users-store";
import { getSessionAdmin } from "@/lib/session";
import { hashPassword } from "@/lib/local-users-store";
import { recordAdminAction } from "@/lib/audit";
import { revokeAllForEmail } from "@/lib/session-store";
import { isEphemeralHost, isLocalRequest } from "@/lib/server-host";

/** Row returned to the admin page after creating an account. */
interface CreatedUser {
  id: string;
  email: string;
  full_name: string;
  role: string;
  program_id: string | null;
  current_year?: number | null;
  created_at?: string;
}

function isEmailTaken(users: StoredLocalUser[], email: string, excludeId?: string) {
  const normalized = String(email).toLowerCase().trim();
  return users.some(
    (u) =>
      u.email?.toLowerCase().trim() === normalized && u.id !== excludeId
  );
}

// GET — list all users (admin only)
export async function GET(request: NextRequest) {
  try {
    const local = isLocalRequest(request);

    const admin = await getSessionAdmin(request);
    if (!admin) {
      return NextResponse.json({ error: "Admin access required" }, { status: 403 });
    }

    const { createClient } = await import("@/lib/supabase/server");
    const supabase = await createClient();

    if (local || (!supabase && !isEphemeralHost())) {
      const users = readLocalUsers().map(publicUser);
      return NextResponse.json({ users });
    }

    const { createAdminClient } = await import("@/lib/supabase/server");
    const adminClient = await createAdminClient();
    if (!adminClient) {
      if (isEphemeralHost()) {
        // Configuration detail belongs in the log, not in the admin UI.
        console.error("[admin.users] no database configured on this host");
        return NextResponse.json(
          {
            error: "We couldn't load users right now. Please try again shortly.",
            code: "service_unavailable",
            not_persisted: true,
          },
          { status: 503 }
        );
      }
      return NextResponse.json({ users: [] });
    }
    const { data: users, error } = await adminClient
      .from("profiles")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) throw error;

    return NextResponse.json({ users: users || [] });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to fetch users" },
      { status: 500 }
    );
  }
}

// POST — create a new user account (admin only)
export async function POST(request: NextRequest) {
  try {
    // Every write below runs with the service-role key (account creation,
    // profile/role updates, auth deletion). The caller must be an admin, and
    // the check has to happen before any of it — it used to run only in the
    // file-fallback branch, which let any caller escalate or delete accounts.
    const adminGuard = await getSessionAdmin(request);
    if (!adminGuard) {
      return NextResponse.json({ error: "Admin access required" }, { status: 403 });
    }
    const local = isLocalRequest(request);
    const body = await request.json();
    const { email, password, full_name, role, program_id } = body;

    if (!email || !password) {
      return NextResponse.json(
        { error: "Email and password are required" },
        { status: 400 }
      );
    }

    const { createClient } = await import("@/lib/supabase/server");
    const supabase = await createClient();

    if (local || (!supabase && !isEphemeralHost())) {
      if (!(await getSessionAdmin(request))) {
        return NextResponse.json({ error: "Admin access required" }, { status: 403 });
      }
      const newUser: StoredLocalUser = {
        id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        email: String(email).toLowerCase().trim(),
        full_name: full_name || String(email).split("@")[0],
        role: role || "student",
        password_hash: hashPassword(String(password)),
        program_id: program_id || null,
        current_year: role === "admin" ? undefined : 1,
        created_at: new Date().toISOString(),
      };
      let emailTaken = false;
      const saved = updateLocalUsers((users) => {
        if (isEmailTaken(users, email)) {
          emailTaken = true;
          return users;
        }
        users.push(newUser);
        return users;
      });
      if (emailTaken) {
        return NextResponse.json(
          { error: "An account with this email already exists" },
          { status: 409 }
        );
      }
      if (!saved) {
        return NextResponse.json(
          {
            error:
              "Could not save the account — the server could not write to its user store, so nothing was created. Please try again, or connect Supabase so accounts persist.",
            not_persisted: true,
          },
          { status: 507 }
        );
      }
      const admin = await getSessionAdmin(request);
      await recordAdminAction(request, admin, "user.create", "user", newUser.id, `Created ${newUser.role} account ${newUser.email}`);
      return NextResponse.json({ user: publicUser(newUser), message: "Account created" });
    }

    // Try Supabase first
    let createdUser: CreatedUser | null = null; // Supabase-created or file-backed user
    let supabaseCreated = false;

    const { createAdminClient } = await import("@/lib/supabase/server");
    const adminSupabase = await createAdminClient();

    if (adminSupabase) {
      const { data: sbUser, error: createError } =
        await adminSupabase.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
          user_metadata: {
            full_name: full_name || email.split("@")[0],
            role: role || "student",
            current_year: role === "admin" ? null : 1,
          },
        });

      if (!createError && sbUser?.user) {
        supabaseCreated = true;
        createdUser = {
          id: sbUser.user.id,
          email: sbUser.user.email ?? String(email),
          full_name: full_name || email.split("@")[0],
          role: role || "student",
          program_id: program_id || null,
          current_year: role === "admin" ? null : 1,
        };

        // Update role, program, and year if not defaults
        const updates: Record<string, unknown> = {};
        if (role && role !== "student") updates.role = role;
        if (program_id) updates.program_id = program_id;
        if (Object.keys(updates).length > 0) {
          await adminSupabase
            .from("profiles")
            .update(updates)
            .eq("id", sbUser.user.id);
        }
      }
    }

    // Supabase failed or unavailable — fall back to local file
    if (!supabaseCreated) {
      if (!(await getSessionAdmin(request))) {
        return NextResponse.json({ error: "Admin access required" }, { status: 403 });
      }
      const localUser: StoredLocalUser = {
        id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        email: String(email).toLowerCase().trim(),
        full_name: full_name || String(email).split("@")[0],
        role: role || "student",
        password_hash: hashPassword(String(password)),
        program_id: program_id || null,
        current_year: role === "admin" ? undefined : 1,
        created_at: new Date().toISOString(),
      };
      let emailTaken = false;
      const saved = updateLocalUsers((users) => {
        if (isEmailTaken(users, email)) {
          emailTaken = true;
          return users;
        }
        users.push(localUser);
        return users;
      });
      if (emailTaken) {
        return NextResponse.json(
          { error: "An account with this email already exists" },
          { status: 409 }
        );
      }
      if (!saved) {
        return NextResponse.json(
          {
            error:
              "Could not save the account — the server could not write to its user store, so nothing was created. Please try again, or connect Supabase so accounts persist.",
            not_persisted: true,
          },
          { status: 507 }
        );
      }
      createdUser = publicUser(localUser);
    }

    if (!createdUser) {
      return NextResponse.json(
        { error: "Failed to create user" },
        { status: 500 }
      );
    }

    const actingAdmin = await getSessionAdmin(request);
    await recordAdminAction(request, actingAdmin, "user.create", "user", createdUser.id, `Created ${role || "student"} account ${email}`);

    return NextResponse.json({
      user: createdUser,
      message: "Account created successfully",
      temp_password: password,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to create user" },
      { status: 500 }
    );
  }
}

// PATCH — update a user (name, role, program, or password reset) — admin only
export async function PATCH(request: NextRequest) {
  try {
    // Every write below runs with the service-role key (account creation,
    // profile/role updates, auth deletion). The caller must be an admin, and
    // the check has to happen before any of it — it used to run only in the
    // file-fallback branch, which let any caller escalate or delete accounts.
    const adminGuard = await getSessionAdmin(request);
    if (!adminGuard) {
      return NextResponse.json({ error: "Admin access required" }, { status: 403 });
    }
    const local = isLocalRequest(request);
    const body = await request.json();
    const userId = body.id;

    if (!userId) {
      return NextResponse.json({ error: "User ID is required" }, { status: 400 });
    }

    const { createClient, createAdminClient } = await import("@/lib/supabase/server");
    const supabase = await createClient();

    if (local || (!supabase && !isEphemeralHost())) {
      if (!(await getSessionAdmin(request))) {
        return NextResponse.json({ error: "Admin access required" }, { status: 403 });
      }
      let user: StoredLocalUser | undefined;
      let emailTaken = false;
      let roleBlocked = false;
      updateLocalUsers((users) => {
        user = users.find((u) => u.id === userId);
        if (!user) return users;
        if (body.email && isEmailTaken(users, body.email, userId)) {
          emailTaken = true;
          return users;
        }
        if (user.id === "admin-001" && body.role && body.role !== "admin") {
          roleBlocked = true;
          return users;
        }
        if (body.email) user.email = String(body.email).toLowerCase().trim();
        if (body.full_name !== undefined) user.full_name = body.full_name;
        if (body.role) user.role = body.role;
        if (body.program_id !== undefined) user.program_id = body.program_id || null;
        if (body.current_year !== undefined) user.current_year = body.current_year;
        if (body.password) {
          user.password_hash = hashPassword(String(body.password));
          delete user.password;
        }
        return users;
      });
      if (!user) {
        return NextResponse.json({ error: "User not found" }, { status: 404 });
      }
      if (emailTaken) {
        return NextResponse.json(
          { error: "An account with this email already exists" },
          { status: 409 }
        );
      }
      if (roleBlocked) {
        return NextResponse.json(
          { error: "The built-in admin account cannot change role" },
          { status: 400 }
        );
      }
      const admin = await getSessionAdmin(request);
      await recordAdminAction(request, admin, "user.update", "user", userId, `Updated account ${user.email}`);
      if (body.password) await revokeAllForEmail(String(body.email || userId));
      return NextResponse.json({ user: publicUser(user), message: "Account updated" });
    }

    // Try Supabase first — but local-file ids (e.g. "user-1712…") are not
    // UUIDs; passing them to auth/profiles throws a Postgres type error, so
    // only contact Supabase for UUID ids and fall back to the file store.
    const looksLikeUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(userId));
    let supabaseUpdated = false;
    const adminSupabase = looksLikeUuid ? await createAdminClient() : null;

    if (adminSupabase) {
      const updates: Record<string, unknown> = {};
      if (body.full_name !== undefined) updates.full_name = body.full_name;
      if (body.role) updates.role = body.role;
      if (body.program_id !== undefined) updates.program_id = body.program_id || null;
      if (body.current_year !== undefined) updates.current_year = body.current_year;
      if (Object.keys(updates).length > 0) {
        const { error: profileError } = await adminSupabase.from("profiles").update(updates).eq("id", userId);
        if (!profileError) supabaseUpdated = true;
      }
      if (body.email) {
        const { error: emailError } = await adminSupabase.auth.admin.updateUserById(userId, {
          email: String(body.email).toLowerCase().trim(),
        });
        if (!emailError) supabaseUpdated = true;
      }
      if (body.password) {
        const { error: pwError } = await adminSupabase.auth.admin.updateUserById(userId, {
          password: String(body.password),
        });
        if (!pwError) supabaseUpdated = true;
      }
    }

    // Supabase failed — fall back to local file
    if (!supabaseUpdated) {
      if (!(await getSessionAdmin(request))) {
        return NextResponse.json({ error: "Admin access required" }, { status: 403 });
      }
      let user: StoredLocalUser | undefined;
      let emailTaken = false;
      let roleBlocked = false;
      updateLocalUsers((users) => {
        user = users.find((u) => u.id === userId);
        if (!user) return users;
        if (body.email && isEmailTaken(users, body.email, userId)) {
          emailTaken = true;
          return users;
        }
        if (user.id === "admin-001" && body.role && body.role !== "admin") {
          roleBlocked = true;
          return users;
        }
        if (body.email) user.email = String(body.email).toLowerCase().trim();
        if (body.full_name !== undefined) user.full_name = body.full_name;
        if (body.role) user.role = body.role;
        if (body.program_id !== undefined) user.program_id = body.program_id || null;
        if (body.current_year !== undefined) user.current_year = body.current_year;
        if (body.password) {
          user.password_hash = hashPassword(String(body.password));
          delete user.password;
        }
        return users;
      });
      if (!user) {
        return NextResponse.json({ error: "User not found" }, { status: 404 });
      }
      if (emailTaken) {
        return NextResponse.json(
          { error: "An account with this email already exists" },
          { status: 409 }
        );
      }
      if (roleBlocked) {
        return NextResponse.json(
          { error: "The built-in admin account cannot change role" },
          { status: 400 }
        );
      }
      const actingAdmin = await getSessionAdmin(request);
      await recordAdminAction(request, actingAdmin, "user.update", "user", userId, `Updated account ${body.email || userId}${body.password ? " (password reset)" : ""}`);
      if (body.password) await revokeAllForEmail(String(body.email || userId));
      return NextResponse.json({ message: "Account updated" });
    }

    const actingAdmin = await getSessionAdmin(request);
    await recordAdminAction(request, actingAdmin, "user.update", "user", userId, `Updated account ${body.email || userId}${body.password ? " (password reset)" : ""}`);
    if (body.password) await revokeAllForEmail(String(body.email || userId));
    return NextResponse.json({ message: "Account updated" });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to update user" },
      { status: 500 }
    );
  }
}

// DELETE — remove a user (admin only)
export async function DELETE(request: NextRequest) {
  try {
    // Every write below runs with the service-role key (account creation,
    // profile/role updates, auth deletion). The caller must be an admin, and
    // the check has to happen before any of it — it used to run only in the
    // file-fallback branch, which let any caller escalate or delete accounts.
    const adminGuard = await getSessionAdmin(request);
    if (!adminGuard) {
      return NextResponse.json({ error: "Admin access required" }, { status: 403 });
    }
    const local = isLocalRequest(request);
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get("id");

    if (!userId) {
      return NextResponse.json({ error: "User ID is required" }, { status: 400 });
    }

    const { createAdminClient } = await import("@/lib/supabase/server");
    const adminSupabase = await createAdminClient();

    // Try Supabase first
    if (adminSupabase && !local) {
      const { error } = await adminSupabase.auth.admin.deleteUser(userId);
      if (!error) {
        const actingAdmin = await getSessionAdmin(request);
        await recordAdminAction(request, actingAdmin, "user.delete", "user", userId, `Deleted account ${userId}`);
        return NextResponse.json({ success: true });
      }
    }

    // Supabase failed or unavailable — fall back to file mode
    if (!(await getSessionAdmin(request))) {
      return NextResponse.json({ error: "Admin access required" }, { status: 403 });
    }
    let target: StoredLocalUser | undefined;
    let targetIsAdmin = false;
    const saved = updateLocalUsers((users) => {
      target = users.find((u) => u.id === userId);
      if (!target) return users;
      if (target.role === "admin") {
        targetIsAdmin = true;
        return users;
      }
      return users.filter((u) => u.id !== userId);
    });
    if (!target) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }
    if (targetIsAdmin) {
      return NextResponse.json(
        { error: "Admin accounts cannot be deleted" },
        { status: 400 }
      );
    }
    if (!saved) {
      return NextResponse.json(
        { error: "Could not delete user — storage is not writable." },
        { status: 507 }
      );
    }
    const targetEmail = target.email;

    // Clean up orphaned data (locked updates, so other saves are kept)
    try {
      const { updateServerAttempts } = await import("@/lib/data");
      updateServerAttempts((attempts) =>
        attempts.filter(
          (a) => a.participant_id !== userId && a.participant_email !== targetEmail
        )
      );
    } catch { /* non-fatal */ }
    try {
      const notifsPath = join(process.cwd(), ".ollin-notifications.json");
      if (existsSync(notifsPath)) {
        updateJsonFile<Array<{ user_id?: string }>>(notifsPath, [], (notifs) =>
          notifs.filter((n) => n.user_id !== userId)
        );
      }
    } catch { /* non-fatal */ }
    try {
      const savedPath = join(process.cwd(), ".ollin-saved-quizzes.json");
      if (existsSync(savedPath)) {
        updateJsonFile<Array<{ user_id?: string }>>(savedPath, [], (savedQuizzes) =>
          savedQuizzes.filter((s) => s.user_id !== userId)
        );
      }
    } catch { /* non-fatal */ }

    const actingAdmin = await getSessionAdmin(request);
    await recordAdminAction(request, actingAdmin, "user.delete", "user", userId, `Deleted account ${target.email}`);
    return NextResponse.json({ success: true, message: "User deleted" });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to delete user" },
      { status: 500 }
    );
  }
}
