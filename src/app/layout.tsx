import type { Metadata } from "next";
import "./globals.css";
import { ToastProvider, ConfirmProvider } from "@/components/ui/toast";
import { PerfProbe } from "@/components/PerfProbe";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";

export const metadata: Metadata = {
  // Base URL for canonical links and social previews. Change it with
  // NEXT_PUBLIC_SITE_URL when the site moves to another domain.
  metadataBase: new URL(SITE_URL),
  title: {
    default: `${SITE_NAME} — Turn your notes into a quiz`,
    template: `%s | ${SITE_NAME}`,
  },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  keywords: [
    "quiz",
    "quiz maker",
    "study",
    "past questions",
    "test quizzes",
    "learning",
    "education",
    "students",
  ],
  authors: [{ name: SITE_NAME }],
  alternates: { canonical: "/" },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, "max-image-preview": "large" },
  },
  openGraph: {
    title: `${SITE_NAME} — Turn your notes into a quiz`,
    description: "Turn your study material into a quiz and share it in seconds.",
    url: SITE_URL,
    siteName: SITE_NAME,
    type: "website",
  },
  twitter: {
    card: "summary",
    title: `${SITE_NAME} — Turn your notes into a quiz`,
    description: "Turn your study material into a quiz and share it in seconds.",
  },
  icons: {
    // Google shows a site icon in results only for square icons of 48px or more
    // (multiple of 48: 48, 96, 144, 192). Offer the 192px PNG first.
    icon: [
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/favicon.ico", sizes: "any" },
    ],
    apple: "/icon-192.png",
  },
  manifest: "/manifest.json",
};

export const viewport = {
  themeColor: "#f4f8f5",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

// Tells Google the site name is "OLLIN". Without this, Google shows the
// domain name (it.com) next to results on the subdomain.
const websiteJsonLd = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: SITE_NAME,
  alternateName: "OLLIN Past Questions",
  url: SITE_URL,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="h-full">
      <body className="min-h-full flex flex-col antialiased relative">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(websiteJsonLd).replace(/</g, "\\u003c"),
          }}
        />
        <PerfProbe />
        <ToastProvider>
          <ConfirmProvider>
            <div className="relative z-10 flex flex-col min-h-full">{children}</div>
          </ConfirmProvider>
        </ToastProvider>
        <script
          dangerouslySetInnerHTML={{
            __html: `if ('serviceWorker' in navigator) window.addEventListener('load', function() {
              // Loopback is the dev server. A worker there only ever serves stale
              // build chunks, which Next reports as "module factory is not
              // available" — so drop any worker and skip registering.
              if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') {
                navigator.serviceWorker.getRegistrations().then(function (rs) {
                  rs.forEach(function (r) { r.unregister(); });
                }).catch(function () {});
                return;
              }
              navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(function(){});
              var hadController = !!navigator.serviceWorker.controller;
              var reloading = false;
              navigator.serviceWorker.addEventListener('controllerchange', function() {
                // The FIRST controllerchange is the worker claiming the page
                // (skipWaiting + clients.claim), not an update. Reloading on it
                // yanked the document out from under a click or a save, which
                // showed up as a surprise refresh with half-loaded data.
                if (!hadController) { hadController = true; return; }
                if (reloading) return;
                reloading = true;
                window.location.reload();
              });
            });`,
          }}
        />
      </body>
    </html>
  );
}
