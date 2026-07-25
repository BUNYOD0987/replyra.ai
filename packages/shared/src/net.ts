import { lookup } from "node:dns/promises"
import { isIP } from "node:net"

/* ── IPv4 CIDR containment (dependency-free) ──────── */

function v4ToInt(ip: string): number {
  const p = ip.split(".").map(Number)
  return (((p[0] << 24) >>> 0) + (p[1] << 16) + (p[2] << 8) + p[3]) >>> 0
}

function inV4Cidr(ip: string, base: string, bits: number): boolean {
  const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0
  return (v4ToInt(ip) & mask) === (v4ToInt(base) & mask)
}

// IANA special-use / private IPv4 ranges — deny by default.
const BLOCKED_V4: Array<[string, number]> = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10], // CGNAT
  ["127.0.0.0", 8], // loopback
  ["169.254.0.0", 16], // link-local / cloud metadata
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24], // TEST-NET-1
  ["192.88.99.0", 24], // 6to4 relay anycast
  ["192.168.0.0", 16],
  ["198.18.0.0", 15], // benchmarking
  ["198.51.100.0", 24], // TEST-NET-2
  ["203.0.113.0", 24], // TEST-NET-3
  ["224.0.0.0", 4], // multicast
  ["240.0.0.0", 4], // reserved
  ["255.255.255.255", 32], // broadcast
]

function isPrivateV4(ip: string): boolean {
  return BLOCKED_V4.some(([base, bits]) => inV4Cidr(ip, base, bits))
}

/** True if an IP literal is private/loopback/link-local/reserved (SSRF-unsafe). */
export function isPrivateIp(ip: string): boolean {
  const kind = isIP(ip)
  if (kind === 4) return isPrivateV4(ip)
  if (kind !== 6) return true // not a valid IP → treat as unsafe

  const lower = ip.toLowerCase()
  if (lower === "::1" || lower === "::") return true

  // IPv4-mapped (::ffff:a.b.c.d) and IPv4-compatible (::a.b.c.d) → check the v4.
  const embedded = lower.match(/(?:::ffff:|::)(\d+\.\d+\.\d+\.\d+)$/)
  if (embedded) return isPrivateV4(embedded[1])

  // fc00::/7 (ULA), fe80::/10 (link-local), ff00::/8 (multicast).
  if (lower.startsWith("fc") || lower.startsWith("fd")) return true
  if (
    lower.startsWith("fe8") ||
    lower.startsWith("fe9") ||
    lower.startsWith("fea") ||
    lower.startsWith("feb")
  )
    return true
  if (lower.startsWith("ff")) return true
  return false
}

/**
 * Validate a URL is safe to fetch server-side and return the single public IP
 * to pin the connection to (prevents DNS rebinding — the fetch must reuse THIS
 * address, not re-resolve). http(s) only; rejects any host resolving to a
 * private/reserved address.
 */
export async function resolvePublicTarget(
  raw: string,
): Promise<{ url: URL; ip: string; family: number }> {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new Error("invalid_url")
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("unsupported_protocol")
  }
  const host = url.hostname.replace(/^\[|\]$/g, "")

  if (isIP(host)) {
    if (isPrivateIp(host)) throw new Error("blocked_host")
    return { url, ip: host, family: isIP(host) }
  }

  const results = await lookup(host, { all: true })
  if (results.length === 0) throw new Error("dns_no_records")
  // Reject if ANY resolved address is private (defeats split-horizon tricks).
  for (const { address } of results) {
    if (isPrivateIp(address)) throw new Error("blocked_host")
  }
  const chosen = results[0]
  return { url, ip: chosen.address, family: chosen.family }
}

/** Back-compat: validate only (used for early rejection at submit time). */
export async function assertPublicUrl(raw: string): Promise<void> {
  await resolvePublicTarget(raw)
}

const MAX_BYTES = 10 * 1024 * 1024 // 10 MB
const TIMEOUT_MS = 15_000

/** Request shape for safeFetch — a deliberate subset of RequestInit: enough
 *  for workflow action/webhook nodes (method + JSON body), nothing that could
 *  bypass the SSRF pinning (no custom dispatcher/signal/redirect). */
export type SafeFetchInit = {
  method?: string
  headers?: Record<string, string>
  body?: string
}

/**
 * SSRF-safe fetch for user-supplied URLs. Pins the validated IP so a rebinding
 * attack can't swap in a private address between validation and connect,
 * re-validates each redirect hop, enforces a whole-call timeout, and caps the
 * streamed body size. Node-only (uses undici Agent).
 *
 * `init` is re-sent as-is on every redirect hop (each hop is re-validated).
 */
export async function safeFetch(
  raw: string,
  maxHops = 3,
  init: SafeFetchInit = {},
): Promise<Uint8Array> {
  // Use undici's own fetch + Agent (same version) — passing a standalone-undici
  // Agent to Node's built-in fetch fails with UND_ERR_INVALID_ARG.
  const { Agent, fetch } = await import("undici")
  const ac = new AbortController()
  const timer = setTimeout(() => ac.abort(), TIMEOUT_MS)
  try {
    let target = raw
    for (let hop = 0; hop <= maxHops; hop++) {
      const { url, ip, family } = await resolvePublicTarget(target)

      // Pin the connection to the validated IP; keep TLS SNI + Host = original.
      const dispatcher = new Agent({
        connect: {
          // Force the socket to the pre-validated IP. undici calls lookup with
          // `all: true`, so return the address-array form.
          lookup: (_hostname, _opts, cb) =>
            (cb as (e: Error | null, a: Array<{ address: string; family: number }>) => void)(null, [
              { address: ip, family },
            ]),
        },
      })

      const res = await fetch(url, {
        method: init.method ?? "GET",
        headers: init.headers,
        body: init.body,
        redirect: "manual",
        signal: ac.signal,
        dispatcher,
      })

      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get("location")
        if (!loc) throw new Error("redirect_without_location")
        target = new URL(loc, url).toString()
        continue
      }
      if (!res.ok) throw new Error(`fetch_failed_${res.status}`)

      // Stream with an incremental cap — never trust Content-Length.
      const chunks: Uint8Array[] = []
      let total = 0
      const reader = res.body?.getReader()
      if (!reader) return new Uint8Array(0)
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        total += value.byteLength
        if (total > MAX_BYTES) {
          await reader.cancel()
          throw new Error("response_too_large")
        }
        chunks.push(value)
      }
      const out = new Uint8Array(total)
      let off = 0
      for (const c of chunks) {
        out.set(c, off)
        off += c.byteLength
      }
      // Content-Type цепляем к массиву как необязательное свойство: менять
      // сигнатуру ради него значило бы править все вызовы, а нужен он только
      // ингестии — чтобы выбрать парсер по типу ответа, а не по суффиксу URL.
      ;(out as Uint8Array & { contentType?: string }).contentType =
        res.headers.get("content-type") ?? ""
      return out
    }
    throw new Error("too_many_redirects")
  } finally {
    clearTimeout(timer)
  }
}
