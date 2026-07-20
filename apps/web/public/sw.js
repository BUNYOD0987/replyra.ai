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
      .then(() => self.clients.claim()),
  )
})

self.addEventListener("fetch", (event) => {
  const req = event.request
  // Only page navigations. Anything else — API calls, streams, assets — goes
  // straight to the network untouched.
  if (req.mode !== "navigate") return

  event.respondWith(
    fetch(req).catch(() =>
      caches.match(OFFLINE_URL).then((r) => r ?? new Response("", { status: 504 })),
    ),
  )
})
