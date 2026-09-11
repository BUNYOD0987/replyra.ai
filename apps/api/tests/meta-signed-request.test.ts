import { describe, expect, test } from "bun:test"
import { createHmac } from "node:crypto"
import { deletionConfirmationCode, parseSignedRequest } from "../src/services/meta-signed-request"

const b64url = (s: string | Buffer) => Buffer.from(s).toString("base64url")

function sign(payload: object, secret: string): string {
  const body = b64url(JSON.stringify(payload))
  const sig = createHmac("sha256", secret).update(body).digest()
  return `${b64url(sig)}.${body}`
}

const PAYLOAD = { algorithm: "HMAC-SHA256", issued_at: 1789130000, user_id: "17841400000000001" }

describe("parseSignedRequest", () => {
  test("верная подпись — возвращает user_id и issued_at", () => {
    const parsed = parseSignedRequest(sign(PAYLOAD, "secret-a"), ["secret-a"])
    expect(parsed).toEqual({ userId: "17841400000000001", issuedAt: 1789130000 })
  })

  test("подпись любым из наших секретов", () => {
    expect(parseSignedRequest(sign(PAYLOAD, "secret-b"), ["secret-a", "secret-b"])).not.toBeNull()
  })

  test("чужой секрет, подменённое тело, мусор — null", () => {
    expect(parseSignedRequest(sign(PAYLOAD, "evil"), ["secret-a"])).toBeNull()
    const [sig] = sign(PAYLOAD, "secret-a").split(".")
    const tampered = `${sig}.${b64url(JSON.stringify({ ...PAYLOAD, user_id: "1" }))}`
    expect(parseSignedRequest(tampered, ["secret-a"])).toBeNull()
    expect(parseSignedRequest("not-a-signed-request", ["secret-a"])).toBeNull()
    expect(parseSignedRequest("", ["secret-a"])).toBeNull()
    expect(parseSignedRequest(sign(PAYLOAD, "secret-a"), [])).toBeNull()
  })

  test("без user_id или с другим алгоритмом — null", () => {
    expect(parseSignedRequest(sign({ algorithm: "HMAC-SHA256" }, "s"), ["s"])).toBeNull()
    expect(parseSignedRequest(sign({ ...PAYLOAD, algorithm: "MD5" }, "s"), ["s"])).toBeNull()
  })
})

describe("deletionConfirmationCode", () => {
  test("стабилен для одного запроса и не раскрывает user_id", () => {
    const a = deletionConfirmationCode("17841400000000001", 1789130000)
    expect(a).toBe(deletionConfirmationCode("17841400000000001", 1789130000))
    expect(a).toMatch(/^ig-[a-f0-9]{12}$/)
    expect(a).not.toContain("1784140")
    expect(deletionConfirmationCode("17841400000000002", 1789130000)).not.toBe(a)
  })
})
