import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

// Only the public pages. Login, signup, quiz codes, dashboard and admin are
// not listed on purpose.
export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return [
    { url: `${SITE_URL}/`, lastModified: now, changeFrequency: "weekly", priority: 1 },
    { url: `${SITE_URL}/join`, lastModified: now, changeFrequency: "monthly", priority: 0.6 },
    { url: `${SITE_URL}/support`, lastModified: now, changeFrequency: "monthly", priority: 0.5 },
  ];
}
