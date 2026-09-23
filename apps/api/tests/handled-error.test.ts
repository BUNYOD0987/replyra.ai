import { afterAll, expect, test } from "bun:test"
import { db, schema } from "@replyra/db"
import { eq } from "drizzle-orm"
import { reportHandledError } from "../src/services/ops"

// Уникальный маршрут: строки этого теста не спутать с чужими.
const route = `test handled ${crypto.randomUUID()}`

async function rowsFor(r: string) {
  return db
    .select({ message: schema.platformErrors.message })
    .from(schema.platformErrors)
    .where(eq(schema.platformErrors.route, r))
}

// Запись идёт фоном (void), ждём её появления, а не фиксированную паузу.
async function waitForRows(r: string, n: number) {
  for (let i = 0; i < 50; i++) {
    const rows = await rowsFor(r)
    if (rows.length >= n) return rows
    await Bun.sleep(20)
  }
  return rowsFor(r)
}

afterAll(async () => {
  await db.delete(schema.platformErrors).where(eq(schema.platformErrors.route, route))
  await db.delete(schema.platformErrors).where(eq(schema.platformErrors.route, `${route} aborted`))
})

test("пойманный сбой попадает в консоль разработчика", async () => {
  expect(reportHandledError({ route, error: new Error("gateway: insufficient credits") })).toBe(
    true,
  )
  const rows = await waitForRows(route, 1)
  expect(rows).toHaveLength(1)
  expect(rows[0].message).toContain("insufficient credits")
})

test("обрыв запроса посетителем — не сбой, не записывается", async () => {
  const ac = new AbortController()
  ac.abort()
  const r = `${route} aborted`
  expect(reportHandledError({ route: r, error: new Error("aborted"), signal: ac.signal })).toBe(
    false,
  )
  await Bun.sleep(200)
  expect(await rowsFor(r)).toHaveLength(0)
})
