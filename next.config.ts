import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /**
   * Keep the client router cache for a few minutes. Next drops the payload of
   * a dynamic page as soon as you leave it by default, so going back to a page
   * you just visited asked the server for it again. A page that keeps its own
   * data (see lib/prefetch) then paints at once instead of reloading.
   */
  experimental: {
    staleTimes: { dynamic: 300, static: 300 },
  },
  /**
   * File extraction requires these at runtime instead of bundling them:
   * - pdfjs-dist: it locates its own worker relative to import.meta.url, so a
   *   bundled chunk breaks it ("Setting up fake worker failed").
   * - mammoth / pdf2json / pdf-lib: heavy parsers used only in the upload path.
   *
   * Excluding them from the bundle means the serverless function must still
   * receive the package itself, which is what outputFileTracingIncludes below
   * guarantees — without it the deployed route fails with
   * "Cannot find module 'pdfjs-dist/legacy/build/pdf.mjs'" from /var/task.
   */
  serverExternalPackages: [
    "pdfjs-dist",
    "mammoth",
    "pdf2json",
    "pdf-lib",
    "dommatrix",
  ],
  /**
   * Baseline hardening headers. There is no CSP here yet — Next injects inline
   * bootstrap scripts, so a useful policy needs nonces and its own change —
   * but clickjacking, MIME sniffing and referrer leakage are cheap to close.
   */
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
      // Private areas must not appear in search results. These pages render
      // on the client, so the header is the reliable signal for crawlers.
      {
        source: "/dashboard/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
      {
        source: "/admin/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
    ];
  },
  outputFileTracingIncludes: {
    // Only the upload route needs the parsers — tracing them into every API
    // function makes each cold start carry ~15MB it never uses.
    "/api/generate-questions/**/*": [
      "./node_modules/pdfjs-dist/**/*",
      "./node_modules/dommatrix/**/*",
      "./node_modules/mammoth/**/*",
      "./node_modules/pdf2json/**/*",
    ],
  },
};

export default nextConfig;
