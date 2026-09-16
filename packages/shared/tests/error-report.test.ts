import { describe, expect, test } from "bun:test"
import {
  ERROR_MESSAGE_LIMIT,
  ERROR_PARAM_LIMIT,
  ERROR_STACK_LIMIT,
  describePlatformError,
  shortenParam,
} from "../src/error-report"

// Чистые тесты записи в «Ошибки платформы» — без базы и сети.

/** Ровно то, что строит Drizzle: текст с запросом и параметрами + cause. */
function drizzleQueryError(query: string, params: unknown[], cause?: unknown) {
  const e = new Error(`Failed query: ${query}\nparams: ${params}`) as Error & {
    query: string
    params: unknown[]
  }
  e.query = query
  e.params = params
  if (cause) e.cause = cause
  return e
}

/** Ошибка postgres.js: код SQLSTATE и detail лежат полями. */
function postgresError(message: string, code: string, detail?: string) {
  return Object.assign(new Error(message), { name: "PostgresError", code, detail })
}

const vector = `[${Array.from({ length: 1536 }, (_, i) => (i / 1536).toFixed(8)).join(",")}]`

describe("describePlatformError", () => {
  test("причина из cause с кодом — первой строкой, вектор не попадает в запись", () => {
    const err = drizzleQueryError(
      'insert into "knowledge_chunks" ("id", "source_id", "content", "embedding") values ($1, $2, $3, $4)',
      ["chunk-1", "src-1", "Доставка по Ташкенту бесплатно", vector],
      postgresError(
        'insert or update on table "knowledge_chunks" violates foreign key constraint',
        "23503",
        'Key (source_id)=(src-1) is not present in table "knowledge_sources".',
      ),
    )

    const { message, stack } = describePlatformError(err)

    expect(message.startsWith("[23503] insert or update on table")).toBe(true)
    expect(message).toContain("is not present in table")
    expect(message).toContain("Failed query: insert into")
    expect(message.length).toBeLessThanOrEqual(ERROR_MESSAGE_LIMIT)
    // От вектора осталось только начало и счётчик отрезанного.
    expect(message).not.toContain(vector)
    expect(message).toContain(`(+${vector.length - ERROR_PARAM_LIMIT})`)

    expect(stack).not.toBeNull()
    expect(stack).not.toContain(vector)
    expect(stack).toContain("Caused by: PostgresError")
    expect(stack?.length).toBeLessThanOrEqual(ERROR_STACK_LIMIT)
  })

  test("причина сохраняется, даже когда запрос сам длиннее лимита", () => {
    const longQuery = `select ${Array.from({ length: 200 }, (_, i) => `"col_${i}"`).join(", ")} from "t"`
    const err = drizzleQueryError(
      longQuery,
      [],
      postgresError('column "col_7" does not exist', "42703"),
    )

    const { message } = describePlatformError(err)

    expect(message.startsWith('[42703] column "col_7" does not exist')).toBe(true)
    expect(message.length).toBe(ERROR_MESSAGE_LIMIT)
  })

  test("пакетная вставка: показываются первые параметры и сколько ещё", () => {
    const params = Array.from({ length: 500 }, (_, i) => `p${i}`)
    const { message } = describePlatformError(drizzleQueryError("insert into t values ...", params))

    expect(message).toContain("p0, p1")
    expect(message).toContain("… (+480)")
    expect(message).not.toContain("p499")
  })

  test("обычная ошибка без cause — как была", () => {
    const err = new Error("AI Gateway timeout")
    const { message, stack } = describePlatformError(err)

    expect(message).toBe("AI Gateway timeout")
    expect(stack).toBe(err.stack ?? null)
    expect(stack).not.toContain("Caused by")
  })

  test("причина без кода — просто её текст", () => {
    const err = new Error("Failed to send", { cause: new Error("ECONNRESET") })
    const { message } = describePlatformError(err)

    expect(message).toBe("ECONNRESET\nFailed to send")
  })

  test("брошена не ошибка, а строка или undefined", () => {
    expect(describePlatformError("boom")).toEqual({ message: "boom", stack: null })
    expect(describePlatformError(undefined)).toEqual({ message: "undefined", stack: null })
  })

  test("длинное сообщение обрезается до лимита столбца", () => {
    const { message } = describePlatformError(new Error("x".repeat(2000)))
    expect(message.length).toBe(ERROR_MESSAGE_LIMIT)
  })
})

describe("shortenParam", () => {
  test("короткие значения — как есть", () => {
    expect(shortenParam("ws-1")).toBe("ws-1")
    expect(shortenParam(42)).toBe("42")
    expect(shortenParam(null)).toBe("null")
    expect(shortenParam(new Date("2026-09-16T10:00:00.000Z"))).toBe("2026-09-16T10:00:00.000Z")
  })

  test("массив чисел укорачивается так же, как строка вектора", () => {
    const arr = Array.from({ length: 1536 }, () => 0.5)
    const out = shortenParam(arr)
    expect(out.startsWith("[0.5,0.5")).toBe(true)
    expect(out.length).toBeLessThan(ERROR_PARAM_LIMIT + 20)
  })
})
