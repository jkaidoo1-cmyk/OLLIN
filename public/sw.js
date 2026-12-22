/*
 * OLLIN service worker — installed app shell + offline study data.
 *
 * Available without a connection:
 *   - the app shell and the dashboard screens the student has opened (the three
 *     quiz views are warmed from the dashboard, along with their router
 *     payloads, so a tap on the bottom nav still opens them);
 *   - read-only GETs for quizzes, courses, saved (test) quizzes and the
 *     student's own attempts + attempt reviews — My attempts and Test quizzes
 *     render their last known contents;
 *   - quiz screens whose paper is saved on the device (see offline-quiz.ts);
 *   - icons, the offline page and build chunks already loaded.
 *
 * Still needs a connection: creating a quiz, and every admin read or write.
 * Taking a quiz does not: the page marks a saved paper locally and queues the
 * result, which is filed through the normal API when the connection returns.
 *
 * Freshness: everything here is network-first. Online, the page always gets the
 * server's answer and the cache is updated behind it; only when the network is
 * unreachable is the stored copy served.
 */

// Bumped whenever the cached page/API shapes change — the activate handler
// deletes every other cache, so a stale shell can't outlive a deployment.
const CACHE = "ollin-v12";

const OFFLINE_URL = "/offline.html";

/**
 * Styled fallback used only if /offline.html is not in the cache yet (a worker
 * installed with no connection, or a cleared cache). A plain-text 503 showed as
 * a bare black page with "Offline" in the corner, which does not look like the
 * app. This keeps the same colours, card and brand mark.
 */
function offlineFallback() {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<meta name="theme-color" content="#f4f8f5" />
<title>OLLIN – You're offline</title>
<style>
*{box-sizing:border-box}
body{margin:0;min-height:100vh;min-height:100dvh;display:grid;place-items:center;padding:24px 18px;background:#f4f8f5;color:#12211a;font-family:'Inter',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;-webkit-font-smoothing:antialiased}
.wrap{width:min(100%,400px)}
.brand{display:flex;align-items:center;justify-content:center;gap:8px;margin-bottom:18px}
.brand svg{width:34px;height:34px;display:block}
.brand-word{font-size:1.5rem;line-height:1;font-weight:800;letter-spacing:-.04em;color:#0b5d34}
.card{background:#fff;border:1px solid #e6ede8;border-radius:22px;padding:28px 22px 22px;text-align:center}
.icon{width:68px;height:68px;margin:0 auto 16px;border-radius:18px;background:#e7f2ea;display:grid;place-items:center}
.icon svg{width:32px;height:32px;stroke:#0f7a45;stroke-width:2;fill:none;stroke-linecap:round;stroke-linejoin:round}
h1{font-size:1.25rem;font-weight:800;letter-spacing:-.03em;line-height:1.2;margin:0 0 8px}
p{font-size:.92rem;color:#6d7d73;line-height:1.55;margin:0 0 20px}
button,a{display:inline-flex;align-items:center;justify-content:center;width:100%;min-height:44px;padding:11px 18px;border-radius:999px;font:inherit;font-size:.9rem;font-weight:700;cursor:pointer;text-decoration:none}
button{appearance:none;border:1px solid transparent;background:#0f7a45;color:#fff}
button:hover{background:#0c6739}
a{margin-top:10px;border:1px solid #dde7e1;background:#fff;color:#33473c}
.status{margin:12px 0 0;font-size:.8rem;color:#6d7d73;min-height:1.2em}
</style>
</head>
<body>
<main class="wrap">
<div class="brand" aria-hidden="true">
<svg viewBox="0 0 24 24"><g transform="translate(12 12) scale(1.100917) translate(-12 -12)"><path d="M 3.355 15.147 A 9.2 9.2 0 1 1 9.157 20.750" fill="none" stroke="#1D4A2E" stroke-width="3.4" stroke-linecap="round"/><circle cx="12" cy="12" r="3.6" fill="#3CC46F"/></g></svg>
<span class="brand-word">OLLIN</span>
</div>
<div class="card">
<div class="icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 20h.01"/><path d="M8.5 16.429a5 5 0 0 1 7 0"/><path d="M5 12.859a10 10 0 0 1 5.17-2.69"/><path d="M19 12.859a10 10 0 0 0-2.007-1.523"/><path d="M2 8.82a15 15 0 0 1 4.177-2.643"/><path d="M22 8.82a15 15 0 0 0-11.288-3.764"/><path d="m2 2 20 20"/></svg></div>
<h1>You're offline</h1>
<p>This screen wasn't saved on your device. Your quizzes, saved test quizzes and past attempts are still on the dashboard. Creating or taking a quiz needs a connection.</p>
<button type="button" onclick="location.reload()">Try again</button>
<a href="/dashboard">Open dashboard</a>
</div>
</main>
<script>window.addEventListener("online",function(){location.reload()});<\/script>
</body>
</html>`;
  return new Response(html, {
    status: 503,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}

/** Store /offline.html when it is missing, so the cache always has it. */
async function keepOfflinePage() {
  try {
    const href = new URL(OFFLINE_URL, self.location.origin).href;
    if (await caches.match(href, { ignoreVary: true })) return;
    const res = await fetch(href, { credentials: "same-origin" });
    if (res.ok) await put(new Request(href), res.clone());
  } catch {
    /* offline: the inline fallback covers it */
  }
}

// Synthetic cache key for React Server Component payloads. They arrive at the
// real route with an ?_rsc= cache-buster, so they are stored under a stable
// path instead of per-URL keys.
const RSC_PREFIX = "/__ollin_rsc";

// Dashboard screens warmed on mount: the quiz views a student opens offline.
const OFFLINE_PAGES = [
  "/dashboard",
  "/dashboard/attempts",
  "/dashboard/test-quizzes",
  "/dashboard/quizzes",
];

// Read-only GETs (matched on pathname, so query variants share the rule).
// Everything else — creation, submissions, admin data — is deliberately absent.
const OFFLINE_API = [
  /^\/api\/auth\/me$/,
  /^\/api\/quizzes$/,
  /^\/api\/courses$/,
  /^\/api\/saved-quizzes$/,
  /^\/api\/my-quizzes$/,
  /^\/api\/attempts$/,
  /^\/api\/attempts\/[^/]+\/review$/,
];

/** Store a copy without letting a storage failure break the response. */
function put(request, response) {
  return caches
    .open(CACHE)
    .then((cache) => cache.put(request, response))
    .catch(() => {});
}

/** Every build file a page's HTML points at: scripts and styles. */
function pageAssets(html) {
  return Array.from(new Set(html.match(/\/_next\/static\/[^"'\s>\\&]+/g) || [])).slice(0, 120);
}

/**
 * Store the build files a page needs, so its cached HTML can render offline.
 *
 * A page whose scripts are missing renders as a white screen: React never
 * starts, so nothing paints. The deploy that served the HTML may be gone by
 * the time the page is opened offline, so the files are fetched now, while the
 * page is still online.
 */
async function keepPageAssets(html) {
  const files = pageAssets(html);
  if (!files.length) return;
  const cache = await caches.open(CACHE);
  await Promise.all(
    files.map(async (file) => {
      try {
        const url = new URL(file, self.location.origin).href;
        if (await caches.match(url, { ignoreVary: true })) return;
        const res = await fetch(url);
        if (res.ok) await cache.put(new Request(url), res.clone());
      } catch {
        /* one missing file must not stop the rest */
      }
    })
  );
}

/** Does the device still hold every build file this page's HTML asks for? */
async function pageIsWhole(html) {
  const files = pageAssets(html);
  for (const file of files) {
    const url = new URL(file, self.location.origin).href;
    if (!(await caches.match(url, { ignoreVary: true }))) return false;
  }
  return true;
}

/**
 * The page to show with no connection: its stored copy when every file it
 * needs is here, the offline notice otherwise. Never a half page.
 */
async function offlineAnswer(request) {
  const hit = await caches.match(request, { ignoreVary: true });
  if (hit) {
    try {
      if (await pageIsWhole(await hit.clone().text())) return hit;
    } catch {
      /* unreadable copy: fall through to the notice */
    }
  }
  return (await caches.match(OFFLINE_URL, { ignoreVary: true })) || offlineFallback();
}

/**
 * Is the stored copy recent enough that warming can skip it?
 * The server's Date header is the age reference; a copy without one counts as
 * stale so it gets refreshed.
 */
async function cachedRecently(key, maxAgeMs) {
  const hit = await caches.match(key, { ignoreVary: true });
  if (!hit) return false;
  const servedAt = Date.parse(hit.headers.get("date") || "");
  return Number.isFinite(servedAt) && Date.now() - servedAt < maxAgeMs;
}

// Warming runs on every dashboard mount, so a recently refreshed entry is left
// alone: without this the same six lists and eight reviews were refetched on
// every navigation.
const WARM_MAX_AGE_MS = 5 * 60_000;
// Reviews of a finished attempt never change, so they are kept far longer.
const REVIEW_MAX_AGE_MS = 6 * 60 * 60_000;

function rscKey(url) {
  return new Request(new URL(RSC_PREFIX + url.pathname, url.origin).toString());
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      // Individual adds: one missing file must not abort the whole install.
      await Promise.all(
        [OFFLINE_URL, "/icon-192.png", "/icon-512.png"].map((path) =>
          cache.add(path).catch(() => {})
        )
      );
      // The screen the installed app opens with, plus the build files it needs.
      // Without them a first launch with no connection shows the offline notice
      // (or, worse, a white page) instead of the app.
      await Promise.all(
        ["/dashboard", "/"].map(async (path) => {
          try {
            const href = new URL(path, self.location.origin).href;
            const page = await fetch(href, { credentials: "same-origin" });
            if (!page.ok) return;
            if (!(page.headers.get("content-type") || "").includes("text/html")) return;
            const html = await page.clone().text();
            await cache.put(new Request(href), page.clone());
            await keepPageAssets(html);
          } catch {
            /* offline install: the dashboard warm-up will do it later */
          }
        })
      );
    })()
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

/**
 * Warm the offline copies while the student is signed in. Triggered by the
 * dashboard layout, so every response here belongs to that session and no
 * private page is fetched at install time (when the worker has no idea who is
 * signed in).
 */
async function warmOfflinePages() {
  const cache = await caches.open(CACHE);

  void keepOfflinePage();

  await Promise.all(
    OFFLINE_PAGES.map(async (path) => {
      const url = new URL(path, self.location.origin);
      const href = url.href;
      try {
        if (!(await cachedRecently(new Request(href), WARM_MAX_AGE_MS))) {
          const page = await fetch(href, { credentials: "same-origin" });
          const type = page.headers.get("content-type") || "";
          if (page.ok && type.includes("text/html")) {
            const html = await page.clone().text();
            await cache.put(new Request(href), page.clone());
            await keepPageAssets(html);
          }
        }
      } catch {
        /* offline: keep whatever copy we already have */
      }
      try {
        if (!(await cachedRecently(rscKey(url), WARM_MAX_AGE_MS))) {
          const rsc = await fetch(href, {
            credentials: "same-origin",
            headers: { RSC: "1" },
          });
          const type = rsc.headers.get("content-type") || "";
          if (rsc.ok && !type.includes("text/html")) {
            await cache.put(rscKey(url), rsc.clone());
          }
        }
      } catch {
        /* offline */
      }
    })
  );

  // The data those pages read. A cached copy is what makes them render instead
  // of showing an empty state when the network is gone.
  const apiPaths = [
    "/api/auth/me",
    "/api/quizzes",
    "/api/courses",
    "/api/saved-quizzes",
    "/api/my-quizzes",
    "/api/attempts?mine=true",
  ];
  for (const path of apiPaths) {
    try {
      const href = new URL(path, self.location.origin).href;
      if (await cachedRecently(new Request(href), WARM_MAX_AGE_MS)) continue;
      const res = await fetch(href, { credentials: "same-origin" });
      if (res.ok) await cache.put(new Request(href), res.clone());
    } catch {
      return; // lost the connection — the rest of the warm-up would fail too
    }
  }

  // Answer reviews are per attempt. The attempt list says which ones exist;
  // only the most recent handful are warmed so this stays a small job.
  try {
    const listKey = new URL("/api/attempts?mine=true", self.location.origin).href;
    const list = await cache.match(new Request(listKey), { ignoreVary: true });
    if (!list) return;
    const { attempts = [] } = await list.clone().json();
    const recent = attempts.filter((a) => a && a.id && a.answers).slice(0, 8);
    for (const attempt of recent) {
      try {
        const href = new URL(
          `/api/attempts/${encodeURIComponent(attempt.id)}/review`,
          self.location.origin
        ).href;
        if (await cachedRecently(new Request(href), REVIEW_MAX_AGE_MS)) continue;
        const res = await fetch(href, { credentials: "same-origin" });
        if (res.ok) await cache.put(new Request(href), res.clone());
      } catch {
        return; // lost the connection — stop the warm-up
      }
    }
  } catch {
    /* no cached attempt list to follow */
  }
}

/**
 * Keep the quiz screen for one share code, so a quiz saved for offline use
 * opens from the home screen instead of the offline notice. Both link forms
 * are stored: a shared link (no query) and the practice link the Test quizzes
 * list uses.
 */
async function warmQuizPage(code) {
  if (!code) return;
  const cache = await caches.open(CACHE);
  const paths = [
    `/quiz/${encodeURIComponent(code)}`,
    `/quiz/${encodeURIComponent(code)}?practice=1`,
  ];
  for (const path of paths) {
    const url = new URL(path, self.location.origin);
    try {
      const page = await fetch(url.href, { credentials: "same-origin" });
      const type = page.headers.get("content-type") || "";
      if (page.ok && type.includes("text/html")) {
        // The page's own build files must be on the device too: an HTML shell
        // whose chunks are missing cannot render offline. The scripts and
        // styles the HTML points at are stored here as well.
        const html = await page.clone().text();
        await cache.put(new Request(url.href), page.clone());
        await keepPageAssets(html);
      }
    } catch {
      /* offline */
    }
    try {
      const rsc = await fetch(url.href, {
        credentials: "same-origin",
        headers: { RSC: "1" },
      });
      const type = rsc.headers.get("content-type") || "";
      if (rsc.ok && !type.includes("text/html")) {
        await cache.put(rscKey(url), rsc.clone());
      }
    } catch {
      /* offline */
    }
  }
}

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "warm-offline") {
    event.waitUntil(warmOfflinePages());
  }
  if (event.data && event.data.type === "warm-quiz-page") {
    event.waitUntil(warmQuizPage(event.data.code));
  }
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Icons and the logo have fixed names, so a cached copy can never be a
  // different file. Cache-first is safe here.
  if (url.pathname.startsWith("/icon-") || url.pathname === "/logo.png") {
    event.respondWith(
      caches.match(request, { ignoreVary: true }).then(
        (hit) =>
          hit ||
          fetch(request).then((res) => {
            if (res.ok) put(request, res.clone());
            return res;
          })
      )
    );
    return;
  }

  // Build chunks: network-first, NOT cache-first. Dev chunk names are stable
  // rather than content-hashed, so serving a cached copy after a rebuild hands
  // the page an old module graph and Next fails with "module factory is not
  // available" — half-loaded pages with stale data.
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok) put(request, res.clone());
          return res;
        })
        .catch(() => caches.match(request, { ignoreVary: true }))
    );
    return;
  }

  // Read-only study data: fresh when the server answers, the last copy when it
  // doesn't. Response bodies (not just the page) are what keep My attempts and
  // Test quizzes populated offline.
  if (OFFLINE_API.some((pattern) => pattern.test(url.pathname))) {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok) put(request, res.clone());
          return res;
        })
        .catch(() =>
          caches.match(request, { ignoreVary: true }).then((hit) => hit || Response.error())
        )
    );
    return;
  }

  // Router payloads for client-side navigation. Without these a cached page
  // still exists, but tapping a bottom-nav link offline would fail.
  if (request.headers.get("RSC") === "1" || url.searchParams.has("_rsc")) {
    const key = rscKey(url);
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok) put(key, res.clone());
          return res;
        })
        .catch(() => caches.match(key, { ignoreVary: true }).then((hit) => hit || Response.error()))
    );
    return;
  }

  // Past-paper pictures: network-first, then the stored copy, so a question
  // that needs its diagram still opens offline.
  if (url.pathname.startsWith("/papers/")) {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok) put(request, res.clone());
          return res;
        })
        .catch(() =>
          caches.match(request, { ignoreVary: true }).then((hit) => hit || Response.error())
        )
    );
    return;
  }

  // Pages: network-first, then the copy stored when it last loaded, then the
  // offline page. Never a blank screen.
  if (request.mode === "navigate") {
    // The page goes to the screen at once; its files are stored in the
    // background, so the next open works with no connection.
    const network = fetch(request);
    event.waitUntil(
      network
        .then(async (res) => {
          if (!res.ok) return;
          const html = await res.clone().text();
          await put(request, res.clone());
          await keepPageAssets(html);
          await keepOfflinePage();
        })
        .catch(() => {})
    );
    event.respondWith(network.catch(() => offlineAnswer(request)));
  }
});
