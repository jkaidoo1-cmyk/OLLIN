import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { startMarks, timed, timingHeaders } from "@/lib/timing";

export async function GET() {
  const marks = startMarks();
  try {
    // The app issues its own signed session cookie (ollin_session) on login,
    // regardless of whether Supabase is configured. Check that first so the
    // cookie works in both local and Supabase mode.
    const { getSessionUserFromCookieStore } = await import("@/lib/session");
    const sessionUser = await timed(marks, "session", () => getSessionUserFromCookieStore());
    if (sessionUser) {
      const { readLocalUsers } = await import("@/lib/local-users-store");
      const stored = readLocalUsers().find((u) => u.id === sessionUser.id);
      // If the user isn't in the local file, read their profile row. The
      // signed cookie is deliberately the LAST resort: it carries what the
      // account looked like when it logged in, so trusting it first made a
      // student who changed class year keep seeing the old year's courses.
      let profile = stored;
      if (!profile) {
        try {
          // Service-role client: the custom session cookie is unknown to
          // Postgres, so row-level security hid the student's own profile from
          // the anonymous client. Profile edits saved to the database were
          // then ignored here and the old year/programme/semester stayed on screen.
          const { createAdminClient } = await import("@/lib/supabase/server");
          const admin = await timed(marks, "client", () => createAdminClient());
          if (admin) {
            const { data, error } = await timed<any>(marks, "profile", () => admin
              .from("profiles")
              .select("id, email, full_name, role, program_id, current_year, current_semester")
              .eq("id", sessionUser.id)
              .single());
            if (!error && data) profile = data;
          }
        } catch { /* Supabase unreachable — fall back to the cookie */ }
      }
      if (!profile && sessionUser.full_name !== undefined && sessionUser.full_name !== null) {
        profile = {
          id: sessionUser.id,
          email: sessionUser.email,
          full_name: sessionUser.full_name,
          role: sessionUser.role,
          program_id: sessionUser.program_id ?? null,
          current_year: sessionUser.current_year ?? null,
          current_semester: (sessionUser as any).current_semester ?? null,
        } as any;
      }
      return NextResponse.json({
        user: {
          id: sessionUser.id,
          email: sessionUser.email,
          full_name: profile?.full_name || sessionUser.email.split("@")[0],
          role: profile?.role || sessionUser.role || "student",
          program_id: (profile as any)?.program_id ?? null,
          current_year: (profile as any)?.current_year ?? 1,
          current_semester: (profile as any)?.current_semester ?? null,
        },
        local: true,
      }, { headers: timingHeaders(marks) });
    }

    // Fallback: Supabase auth cookie (for native Supabase logins, if any).
    const supabase = await createClient();
    if (!supabase) {
      return NextResponse.json({ user: null }, { status: 401 });
    }
    const { data: userData } = await supabase.auth.getUser();
    if (!userData.user) {
      return NextResponse.json({ user: null }, { status: 401 });
    }
    const { data: profile } = await supabase
      .from("profiles")
      .select("id, email, full_name, role, program_id, current_year, current_semester")
      .eq("id", userData.user.id)
      .single();
    return NextResponse.json({
      user: profile || {
        id: userData.user.id,
        email: userData.user.email,
        full_name: userData.user.user_metadata?.full_name || null,
        role: "student",
        program_id: userData.user.user_metadata?.program_id ?? null,
        current_year: userData.user.user_metadata?.current_year ?? null,
        current_semester: userData.user.user_metadata?.current_semester ?? null,
      },
    });
  } catch {
    return NextResponse.json({ user: null }, { status: 401 });
  }
}
