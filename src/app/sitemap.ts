import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";
import { getPastQuestionsIndex } from "@/lib/past-questions";

// Rendered on request so the sitemap follows live data and the build needs no
// database.
export const dynamic = "force-dynamic";

// Only the public pages. Login, signup, quiz codes, dashboard and admin are
// not listed on purpose.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const entries: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}/`, lastModified: now, changeFrequency: "weekly", priority: 1 },
    { url: `${SITE_URL}/past-questions`, lastModified: now, changeFrequency: "weekly", priority: 0.8 },
    { url: `${SITE_URL}/join`, lastModified: now, changeFrequency: "monthly", priority: 0.6 },
    { url: `${SITE_URL}/support`, lastModified: now, changeFrequency: "monthly", priority: 0.5 },
  ];

  try {
    const { programs, courses } = await getPastQuestionsIndex();
    for (const program of programs) {
      entries.push({
        url: `${SITE_URL}/past-questions/program/${program.slug}`,
        lastModified: now,
        changeFrequency: "weekly",
        priority: 0.6,
      });
    }
    for (const course of courses) {
      entries.push({
        url: `${SITE_URL}/past-questions/${course.slug}`,
        lastModified: now,
        changeFrequency: "weekly",
        priority: 0.8,
      });
    }
  } catch {
    /* keep the base entries if the course list cannot be read */
  }

  return entries;
}
