import { beforeEach, expect, mock, test } from "bun:test"
import * as ai from "@replyra/ai"
import * as schema from "@replyra/db/schema"
import type { Job } from "bullmq"

/**
 * Google Таблица как источник: плановое обновление.
 *
 * Таблицу владелец правит сам, поэтому мы перечитываем её раз в полчаса. Чаще
 * всего в ней ничего не изменилось — тогда нельзя ни тратить деньги на
 * эмбеддинги, ни трогать готовый источник: пока он «обрабатывается», агент
 * остался бы без базы знаний.
 */
type Row = {
  id: string
  workspaceId: string
  type: string
  name: string
  status: string
  metaJson: string | null
  blobBase64: null
}
let row: Row
const updates: Record<string, unknown>[] = []
const chunkInserts: Array<Array<{ content: string }>> = []
let chunkDeletes = 0

mock.module("@replyra/db", () => ({
  db: {
    select: () => ({ from: () => ({ where: () => ({ limit: async () => [row] }) }) }),
    update: () => ({
      set: (v: Record<string, unknown>) => ({
        where: async () => {
          updates.push(v)
        },
      }),
    }),
    delete: () => ({
      where: async () => {
        chunkDeletes++
      },
    }),
    insert: () => ({
      values: async (v: Array<{ content: string }>) => {
        chunkInserts.push(v)
      },
    }),
  },
  schema,
}))

const chunkCalls: Array<{ text: string; opts: unknown }> = []
let embedCalls = 0
mock.module("@replyra/ai", () => ({
  ...ai,
  chunkText: (text: string, opts?: unknown) => {
    chunkCalls.push({ text, opts })
    return text.split("\n").filter(Boolean)
  },
  embedTexts: async (values: string[]) => {
    embedCalls++
    return values.map(() => [0.1, 0.2])
  },
}))

let extract: () => Promise<string> = async () => ""
mock.module("../src/services/ingest", () => ({ extractSourceText: () => extract() }))

const { processIngestion } = await import("../src/workers/ingestion.worker")

const SHEET = "Товар: Кроссовки; Цена: 450 000\nТовар: Куртка; Цена: 890 000"
const job = {
  data: { sourceId: "s1", workspaceId: "w1" },
  updateProgress: async () => {},
} as unknown as Job
const sheetRow = (over: Partial<Row> = {}): Row => ({
  id: "s1",
  workspaceId: "w1",
  type: "sheet",
  name: "https://docs.google.com/spreadsheets/d/x/edit",
  status: "pending",
  metaJson: JSON.stringify({ url: "https://docs.google.com/spreadsheets/d/x/edit" }),
  blobBase64: null,
  ...over,
})
const metaOf = (u: Record<string, unknown> | undefined) =>
  JSON.parse((u?.metaJson as string | undefined) ?? "{}") as Record<string, string>

beforeEach(() => {
  row = sheetRow()
  updates.length = 0
  chunkInserts.length = 0
  chunkDeletes = 0
  chunkCalls.length = 0
  embedCalls = 0
  extract = async () => SHEET
})

test("первое чтение: строки таблицы — отдельные фрагменты, источник готов, отпечаток сохранён", async () => {
  await processIngestion(job)

  // Строка таблицы — это товар: резать нужно по строкам, а не по длине.
  expect(chunkCalls[0]?.opts).toEqual({ lines: true })
  expect(chunkInserts[0]?.map((c) => c.content)).toEqual(SHEET.split("\n"))

  const last = updates.at(-1)
  expect(last?.status).toBe("ready")
  expect(metaOf(last).contentHash).toMatch(/^[0-9a-f]{64}$/)
  expect(Number.isNaN(Date.parse(metaOf(last).syncedAt))).toBe(false)
  // Ссылка на таблицу в описании источника остаётся.
  expect(metaOf(last).url).toBe("https://docs.google.com/spreadsheets/d/x/edit")
})

test("плановое обновление, таблица не менялась: ни эмбеддингов, ни записи, источник остаётся готовым", async () => {
  await processIngestion(job)
  const hash = metaOf(updates.at(-1)).contentHash
  row = sheetRow({ status: "ready", metaJson: JSON.stringify({ url: "u", contentHash: hash }) })
  updates.length = 0
  chunkInserts.length = 0
  chunkDeletes = 0
  embedCalls = 0

  await processIngestion(job)

  expect(embedCalls).toBe(0)
  expect(chunkInserts).toHaveLength(0)
  expect(chunkDeletes).toBe(0)
  // Статус не трогаем вовсе: «обрабатывается» оставило бы агента без знаний.
  expect(updates.some((u) => "status" in u)).toBe(false)
  // Но отметку «сверено» обновляем — кабинет показывает, когда читали.
  expect(Number.isNaN(Date.parse(metaOf(updates.at(-1)).syncedAt))).toBe(false)
  expect(metaOf(updates.at(-1)).contentHash).toBe(hash)
})

test("плановое обновление, цены поменялись: фрагменты заменены, статус не мигал", async () => {
  row = sheetRow({ status: "ready", metaJson: JSON.stringify({ url: "u", contentHash: "старый" }) })
  extract = async () => "Товар: Кроссовки; Цена: 480 000"

  await processIngestion(job)

  expect(chunkDeletes).toBe(1)
  expect(chunkInserts[0]?.map((c) => c.content)).toEqual(["Товар: Кроссовки; Цена: 480 000"])
  expect(updates.some((u) => u.status === "processing")).toBe(false)
  expect(updates.at(-1)?.status).toBe("ready")
  expect(metaOf(updates.at(-1)).contentHash).not.toBe("старый")
})

test("плановое обновление, Google не ответил: источник остаётся готовым со старыми данными", async () => {
  // Сбой сети раз в полчаса не должен отключать агенту прайс.
  row = sheetRow({ status: "ready", metaJson: JSON.stringify({ url: "u", contentHash: "h" }) })
  extract = async () => {
    throw new Error("fetch_failed_503")
  }

  await expect(processIngestion(job)).rejects.toThrow("fetch_failed_503")
  expect(updates.some((u) => "status" in u)).toBe(false)
  expect(chunkDeletes).toBe(0)
})

test("плановое обновление, доступ к таблице закрыли: источник в ошибке с понятной причиной", async () => {
  row = sheetRow({ status: "ready", metaJson: JSON.stringify({ url: "u", contentHash: "h" }) })
  extract = async () => {
    throw new Error("sheet_not_public")
  }

  await expect(processIngestion(job)).rejects.toThrow("sheet_not_public")
  expect(updates.at(-1)?.status).toBe("error")
  expect(metaOf(updates.at(-1)).error).toBe("sheet_not_public")
})

test("таблицу снова открыли: источник из ошибки возвращается в строй, причина стёрта", async () => {
  row = sheetRow({
    status: "error",
    metaJson: JSON.stringify({ url: "u", error: "sheet_not_public" }),
  })

  await processIngestion(job)

  expect(updates.at(-1)?.status).toBe("ready")
  expect(metaOf(updates.at(-1)).error).toBeUndefined()
})
