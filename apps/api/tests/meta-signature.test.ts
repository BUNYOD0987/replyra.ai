// Set the app secret BEFORE importing meta.ts — META_APP_SECRET is captured
// at module load from process.env.FB_APP_SECRET.
process.env.FB_APP_SECRET = "test-app-secret-1234567890"

import { expect, test } from "bun:test"
import { createHmac } from "node:crypto"

// Dynamic import after env is set, so META_APP_SECRET picks up FB_APP_SECRET.
const { verifyMetaSignature } = await import("../src/services/meta")

const SECRET = "test-app-secret-1234567890"

/** Compute what Meta would send as X-Hub-Signature-256 over the raw body. */
function sign(rawBody: string): string {
  return `sha256=${createHmac("sha256", SECRET).update(rawBody).digest("hex")}`
}

test("valid signature over raw body passes", () => {
  const raw = '{"entry":[{"messaging":[{"message":{"text":"hi"}}]}]}'
  expect(verifyMetaSignature(raw, sign(raw))).toBe(true)
})

test("signature over re-ordered JSON keys FAILS (why raw bytes matter)", () => {
  // Meta signs exact bytes. A different key order is a different byte stream.
  const metaRaw = '{"object":"page","entry":[{"id":"x"}]}'
  const reordered = '{"entry":[{"id":"x"}],"object":"page"}'
  expect(verifyMetaSignature(metaRaw, sign(reordered))).toBe(false)
})

test("tampered body fails signature check", () => {
  const raw = '{"entry":[]}'
  const sig = sign(raw)
  expect(verifyMetaSignature('{"entry":[{"x":1}]}', sig)).toBe(false)
})

test("missing/empty signature fails", () => {
  expect(verifyMetaSignature("{}", "")).toBe(false)
})

test("handles sha256= prefix and bare hex equally", () => {
  const raw = '{"object":"instagram"}'
  const hex = createHmac("sha256", SECRET).update(raw).digest("hex")
  expect(verifyMetaSignature(raw, `sha256=${hex}`)).toBe(true)
  expect(verifyMetaSignature(raw, hex)).toBe(true)
})

test("вход через Instagram: подпись секретом Instagram-приложения тоже принимается", () => {
  process.env.INSTAGRAM_APP_SECRET = "ig-app-secret-xyz"
  const raw = '{"object":"instagram","entry":[]}'
  const igSig = `sha256=${createHmac("sha256", "ig-app-secret-xyz").update(raw).digest("hex")}`
  expect(verifyMetaSignature(raw, igSig)).toBe(true)
  // Чужой секрет по-прежнему не проходит.
  const bad = `sha256=${createHmac("sha256", "someone-else").update(raw).digest("hex")}`
  expect(verifyMetaSignature(raw, bad)).toBe(false)
  process.env.INSTAGRAM_APP_SECRET = ""
})
