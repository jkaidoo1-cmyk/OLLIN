import type { Metadata } from "next";
import { SITE_DESCRIPTION, SITE_NAME } from "@/lib/site";
import { HomeClient } from "./HomeClient";

// Server page: the HTML (headings, text, links) is in the first response,
// so search engines read the full home page without running JavaScript.
export const metadata: Metadata = {
  title: { absolute: `${SITE_NAME} — Turn your notes into a quiz` },
  description: SITE_DESCRIPTION,
  alternates: { canonical: "/" },
};

export default function Home() {
  return <HomeClient />;
}
