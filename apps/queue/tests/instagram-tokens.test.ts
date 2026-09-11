import { expect, mock, test } from "bun:test"

/**
 * Продление токенов входа через Instagram.
 *
 * Токен живёт ~60 дней: пропусти продление — и бот клиента молча замолкает в
 * директе. База подменена: проверяем, какие аккаунты берутся, что пишется при
 * успехе и что при отозванном токене (просим войти заново, а не долбим Meta).
 */

type Row = { id: string; token: string }
let dueRows: Row[] = []
const updates: Array<{ set: Record<string, unknown> }> = []

mock.module("@replyra/db", () => ({
  db: {
    select: () => ({ from: () => ({ where: async () => dueRows }) }),
    update: () => ({
      set: (set: Record<string, unknown>) => ({
        where: async () => {
          updates.push({ set })
        },
      }),
    }),
  },
  schema: {
    instagramAccounts: {
      id: "id",
      accessTokenEncrypted: "token",
      pageId: "page_id",
      status: "status",
      tokenExpiresAt: "token_expires_at",
    },
  },
}))
mock.module("@replyra/shared", () => ({
  encryptSecret: (s: string) => `enc:${s}`,
  decryptSecret: (s: string) => s.replace(/^enc:/, ""),
}))

const { refreshInstagramTokens } = await import("../src/services/instagram-tokens")

function fetchWith(byToken: Record<string, { status: number; body: unknown }>) {
  const seen: string[] = []
  const f = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input))
    const token = url.searchParams.get("access_token") ?? ""
    seen.push(`${url.searchParams.get("grant_type")}:${token}`)
    const r = byToken[token] ?? { status: 500, body: {} }
    return new Response(JSON.stringify(r.body), { status: r.status })
  }) as typeof fetch
  return { f, seen }
}

test("живой токен продлевается на ~60 дней и перешифровывается", async () => {
  dueRows = [{ id: "a1", token: "enc:old-token" }]
  updates.length = 0
  const now = new Date("2026-09-11T00:00:00Z")
  const { f, seen } = fetchWith({
    "old-token": { status: 200, body: { access_token: "new-token", expires_in: 5184000 } },
  })
  const r = await refreshInstagramTokens(now, f)
  expect(r).toEqual({ refreshed: 1, failed: 0 })
  expect(seen).toEqual(["ig_refresh_token:old-token"])
  expect(updates[0].set.accessTokenEncrypted).toBe("enc:new-token")
  expect((updates[0].set.tokenExpiresAt as Date).toISOString()).toBe("2026-11-10T00:00:00.000Z")
})

test("отозванный токен (код 190) — аккаунт просит войти заново", async () => {
  dueRows = [{ id: "a2", token: "enc:dead" }]
  updates.length = 0
  const { f } = fetchWith({
    dead: { status: 400, body: { error: { code: 190, message: "Error validating access token" } } },
  })
  const r = await refreshInstagramTokens(new Date(), f)
  expect(r).toEqual({ refreshed: 0, failed: 1 })
  expect(updates).toEqual([{ set: expect.objectContaining({ status: "reauth" }) }])
})

test("сбой сети — ничего не портим, повторим завтра", async () => {
  dueRows = [{ id: "a3", token: "enc:ok-but-down" }]
  updates.length = 0
  const { f } = fetchWith({ "ok-but-down": { status: 503, body: {} } })
  const r = await refreshInstagramTokens(new Date(), f)
  expect(r).toEqual({ refreshed: 0, failed: 1 })
  expect(updates).toHaveLength(0)
})
