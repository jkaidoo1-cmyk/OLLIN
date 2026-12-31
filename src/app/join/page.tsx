import type { Metadata } from "next";
import { getSessionUserFromCookieStore } from "@/lib/session";
import { JoinForm } from "./JoinForm";

export const metadata: Metadata = {
  title: "Join a quiz",
  description: "Enter the quiz code from your classmate to take the quiz. No account needed.",
  alternates: { canonical: "/join" },
};

// Server page: resolve the session before the HTML is sent, so the first
// paint already has the logged-in or guest layout. No client check, no jump.
export default async function JoinQuizPage() {
  let initialUser: { name: string } | null = null;
  try {
    const sessionUser = await getSessionUserFromCookieStore();
    if (sessionUser) {
      initialUser = {
        name: sessionUser.full_name || sessionUser.email?.split("@")[0] || "Student",
      };
    }
  } catch {
    /* treat as guest */
  }

  return <JoinForm initialUser={initialUser} />;
}
