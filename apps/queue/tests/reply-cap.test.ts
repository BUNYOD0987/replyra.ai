import { afterAll, beforeEach, expect, test } from "bun:test"

const { connection } = await import("../src/redis")
const { REPLY_CAP_PER_HOUR, takeReplySlot } = await import("../src/services/reply-cap")

const HOUR = 60 * 60 * 1000
// Фиксированное «сейчас» — середина часа, чтобы тест не зависел от того, во
// сколько его запустили, и не попадал на границу часа.
const NOW = 490_000 * HOUR + 30 * 60 * 1000
const conv = "cap-test-conv"
const other = "cap-test-other"

async function wipe() {
  const keys = await connection.keys("cap:reply:cap-test-*")
  if (keys.length > 0) await connection.del(...keys)
}

beforeEach(wipe)
afterAll(async () => {
  await wipe()
  await connection.quit()
})

test("до потолка ответы разрешены, сверх потолка — нет", async () => {
  for (let i = 0; i < REPLY_CAP_PER_HOUR; i++) {
    expect((await takeReplySlot(conv, NOW)).allowed).toBe(true)
  }
  expect((await takeReplySlot(conv, NOW)).allowed).toBe(false)
  expect((await takeReplySlot(conv, NOW)).allowed).toBe(false)
})

test("потолок у каждого чата свой: болтливый чат не глушит соседний", async () => {
  for (let i = 0; i <= REPLY_CAP_PER_HOUR; i++) await takeReplySlot(conv, NOW)
  expect((await takeReplySlot(conv, NOW)).allowed).toBe(false)
  expect((await takeReplySlot(other, NOW)).allowed).toBe(true)
})

test("в следующем часе счёт начинается заново", async () => {
  for (let i = 0; i <= REPLY_CAP_PER_HOUR; i++) await takeReplySlot(conv, NOW)
  expect((await takeReplySlot(conv, NOW)).allowed).toBe(false)

  const next = await takeReplySlot(conv, NOW + HOUR)
  expect(next.allowed).toBe(true)
  expect(next.bucket).toBe(490_001)
})

test("номер часа возвращается вместе с решением — по нему дедуплицируется фраза клиенту", async () => {
  expect((await takeReplySlot(conv, NOW)).bucket).toBe(490_000)
})

test("счётчик не живёт вечно: у ключа есть срок", async () => {
  await takeReplySlot(conv, NOW)
  const ttl = await connection.ttl(`cap:reply:${conv}:490000`)
  expect(ttl).toBeGreaterThan(0)
  expect(ttl).toBeLessThanOrEqual(2 * 60 * 60)
})
