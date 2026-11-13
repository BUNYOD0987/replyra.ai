import { beforeEach, expect, mock, test } from "bun:test"
import * as schema from "@replyra/db/schema"
import * as queuesActual from "@replyra/queues"

/**
 * Какие Google Таблицы перечитывать по расписанию.
 */
type Row = { id: string; workspaceId: string; status: string; metaJson: string | null }
let rows: Row[] = []
mock.module("@replyra/db", () => ({
  db: { select: () => ({ from: () => ({ where: async () => rows }) }) },
  schema,
}))

const added: Array<{ name: string; data: unknown; opts: unknown }> = []
mock.module("@replyra/queues", () => ({
  ...queuesActual,
  getQueue: () => ({
    add: async (name: string, data: unknown, opts?: unknown) => {
      added.push({ name, data, opts })
      return { id: "q" }
    },
  }),
}))

const { SHEET_REFRESH_EVERY_MS, refreshSheetSources } = await import(
  "../src/services/sheet-refresh"
)

const NOW = 1_000 * SHEET_REFRESH_EVERY_MS + 5_000
const sheet = (id: string, status: string, meta: Record<string, unknown> = {}): Row => ({
  id,
  workspaceId: "w1",
  status,
  metaJson: JSON.stringify({ url: "u", ...meta }),
})

beforeEach(() => {
  rows = []
  added.length = 0
})

test("готовая таблица ставится на перечитывание обычной задачей ингестии", async () => {
  rows = [sheet("s1", "ready")]
  expect(await refreshSheetSources(NOW)).toBe(1)

  expect(added).toEqual([
    {
      name: "ingest",
      data: { sourceId: "s1", workspaceId: "w1" },
      // Один раз за получасовое окно: рестарт воркера или двойной запуск
      // расписания не дают второй сверки той же таблицы.
      opts: { jobId: "sheet-s1-1000" },
    },
  ])
})

test("в следующем окне та же таблица получает новую задачу", async () => {
  rows = [sheet("s1", "ready")]
  await refreshSheetSources(NOW)
  await refreshSheetSources(NOW + SHEET_REFRESH_EVERY_MS)
  expect(added.map((a) => (a.opts as { jobId: string }).jobId)).toEqual([
    "sheet-s1-1000",
    "sheet-s1-1001",
  ])
})

test("таблица в ошибке тоже перечитывается: владелец открыл доступ — она оживает сама", async () => {
  // У отказа «таблица закрыта» в кабинете нет кнопки «Повторить»: повтор
  // без действия владельца бессмыслен. Значит, поднять её можем только мы.
  rows = [
    sheet("closed", "error", { error: "sheet_not_public" }),
    sheet("flaky", "error", { error: "fetch_failed_503" }),
  ]
  expect(await refreshSheetSources(NOW)).toBe(2)
})

test("не трогаем то, что уже в работе, и ссылку, которая таблицей не станет", async () => {
  rows = [
    sheet("p", "pending"),
    sheet("x", "processing"),
    sheet("bad", "error", { error: "sheet_link_invalid" }),
  ]
  expect(await refreshSheetSources(NOW)).toBe(0)
  expect(added).toHaveLength(0)
})

test("битое описание источника не роняет обход остальных", async () => {
  rows = [
    { id: "broken", workspaceId: "w1", status: "error", metaJson: "{не json" },
    sheet("ok", "ready"),
  ]
  expect(await refreshSheetSources(NOW)).toBe(2)
})
