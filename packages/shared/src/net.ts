import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/** True if an IP literal is private/loopback/link-local/reserved (SSRF-unsafe). */
export function isPrivateIp(ip: string): boolean {
  if (ip === "0.0.0.0" || ip === "::" || ip === "::1") return true;

  // IPv4-mapped IPv6 (::ffff:a.b.c.d) → check the embedded v4.
  const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  const v4 = mapped ? mapped[1] : isIP(ip) === 4 ? ip : null;

  if (v4) {
    const [a, b] = v4.split(".").map(Number);
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 127) return true; // loopback
    if (a === 0) return true;
    if (a === 169 && b === 254) return true; // link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64/10
    return false;
  }

  // IPv6 private ranges: fc00::/7 (ULA), fe80::/10 (link-local).
  const lower = ip.toLowerCase();
  if (lower.startsWith("fc") || lower.startsWith("fd")) return true;
  if (lower.startsWith("fe8") || lower.startsWith("fe9") || lower.startsWith("fea") || lower.startsWith("feb")) return true;
  return false;
}

/**
 * Validate that a URL is safe to fetch server-side: http(s) only, and its host
 * resolves entirely to public IPs (blocks SSRF to loopback, RFC1918,
 * link-local/cloud-metadata). Throws on violation.
 */
export async function assertPublicUrl(raw: string): Promise<void> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("invalid_url");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("unsupported_protocol");
  }
  // Strip brackets from IPv6 literals (URL keeps them in hostname).
  const host = url.hostname.replace(/^\[|\]$/g, "");
  // Literal IP host — check directly.
  if (isIP(host)) {
    if (isPrivateIp(host)) throw new Error("blocked_host");
    return;
  }
  // Resolve ALL A/AAAA records; reject if any is private.
  const results = await lookup(host, { all: true });
  if (results.length === 0) throw new Error("dns_no_records");
  for (const { address } of results) {
    if (isPrivateIp(address)) throw new Error("blocked_host");
  }
}

const MAX_BYTES = 10 * 1024 * 1024; // 10 MB cap

/**
 * SSRF-safe fetch for user-supplied URLs. Validates the target, follows
 * redirects manually (re-validating each hop), and caps the body size.
 */
export async function safeFetch(raw: string, maxHops = 3): Promise<Uint8Array> {
  let target = raw;
  for (let hop = 0; hop <= maxHops; hop++) {
    await assertPublicUrl(target);
    const res = await fetch(target, { redirect: "manual" });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc) throw new Error("redirect_without_location");
      target = new URL(loc, target).toString();
      continue;
    }
    if (!res.ok) throw new Error(`fetch_failed_${res.status}`);
    const len = Number(res.headers.get("content-length") ?? 0);
    if (len > MAX_BYTES) throw new Error("response_too_large");
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength > MAX_BYTES) throw new Error("response_too_large");
    return buf;
  }
  throw new Error("too_many_redirects");
}
