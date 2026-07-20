"use client"

import { useEffect } from "react"

/**
 * Registers the service worker, which is what makes the browser offer to
 * install the app on a desktop or phone.
 *
 * Registered from a client component after mount rather than in the document
 * head: it must never be on the critical path of the first paint, and a
 * registration failure (private mode, an http origin, a locked-down browser)
 * must be a no-op rather than an error the customer sees.
 */
export default function ServiceWorker() {
  useEffect(() => {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return
    // Wait for load so registration never competes with rendering.
    const register = () => {
      navigator.serviceWorker.register("/sw.js").catch(() => {})
    }
    if (document.readyState === "complete") register()
    else window.addEventListener("load", register, { once: true })
  }, [])

  return null
}
