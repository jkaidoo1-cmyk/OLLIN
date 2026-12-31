/**
 * Public base URL of the site, used for canonical links, sitemap and robots.
 * Set NEXT_PUBLIC_SITE_URL (for example https://ollin.example) when the site
 * runs on another domain. The live domain is the fallback.
 */
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || "https://ollin.gamma.it.com"
).replace(/\/+$/, "");

export const SITE_NAME = "OLLIN";

export const SITE_DESCRIPTION =
  "Create, share, and take quizzes built from your course materials. Track performance across your courses — built for students, by students.";
