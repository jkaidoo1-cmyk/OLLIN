import type { Metadata } from "next";
import { getSessionUserFromCookieStore } from "@/lib/session";
import { SupportForm } from "./SupportForm";

export const metadata: Metadata = {
  title: "Help & support",
  description: "Get help with OLLIN: join a quiz, reset your password, or contact the team.",
  alternates: { canonical: "/support" },
};

// Server page: resolve the session before the HTML is sent, so the first
// paint already has the logged-in or guest layout. No client check, no jump.
export default async function SupportPage() {
  let initialUser: { full_name: string; email: string } | null = null;
  try {
    const sessionUser = await getSessionUserFromCookieStore();
    if (sessionUser) {
      initialUser = {
        full_name: sessionUser.full_name || "",
        email: sessionUser.email || "",
      };
    }
  } catch {
    /* treat as guest */
  }

  return <SupportForm initialUser={initialUser} />;
}
