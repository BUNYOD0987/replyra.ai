/**
 * Service worker — deliberately minimal.
 *
 * It exists for two reasons only: browsers require a fetch handler before they
 * offer to install an app, and a laptop that loses Wi-Fi should show something
 * other than the browser's dinosaur.
 *
 * It does NOT cache pages or API responses. A service worker that serves stale
 * HTML is the classic way to ship a bug you cannot fix by deploying — the
 * customer keeps seeing yesterday's app and no amount of redeploying reaches
 * them. Network is always the source of truth here; the cache holds exactly
 * one offline page.
 */

const VERSION = "v1"
const CACHE = `replyra-shell-${VERSION}`
const OFFLINE_URL = "/offline.html"

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.add(OFFLINE_URL))
      // Take over immediately: a stale worker lingering after a deploy is the
      // problem this file is written to avoid.
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      // Navigation preload: the browser sends the page request itself, as a
      // real navigation, while the worker boots. See the fetch handler.
      .then(() => self.registration.navigationPreload?.enable())
      .then(() => self.clients.claim()),
  )
})

self.addEventListener("fetch", (event) => {
  const req = event.request
  // Only page navigations. Anything else — API calls, streams, assets — goes
  // straight to the network untouched.
  if (req.mode !== "navigate") return

  // The preloaded response first. A navigation re-issued with fetch(req) from
  // the worker goes out with `Sec-Fetch-Dest: empty`, and next-intl only
  // updates the NEXT_LOCALE cookie on document requests — so under this
  // worker the language a person picked was never remembered, and `/` kept
  // redirecting to the language of their first visit. fetch(req) stays as
  // the fallback for browsers without navigation preload.
  event.respondWith(
    Promise.resolve(event.preloadResponse)
      .then((preloaded) => preloaded ?? fetch(req))
      .catch(() => caches.match(OFFLINE_URL).then((r) => r ?? new Response("", { status: 504 }))),
  )
})
