import { expect, mock, test } from "bun:test"
import * as schema from "@replyra/db/schema"

/**
 * Ротация таблицы platform_errors.
 *
 * Ошибки платформы пишутся и из API, и из воркера, и до сих пор ничем не
 * чистились: таблица росла бы вечно. На проде она пока пуста, поэтому проблема
 * не видна — но первый же поток сбоев её проявит, а разгребать выросшую
 * таблицу под нагрузкой хуже, чем не дать ей вырасти.
 */

let deleteWhere: unknown = null
let deleteTable: unknown = null
let deleted = 0

/**
 * Форма ответа — как у настоящего postgres-js: МАССИВ со свойством `count`.
 * Именно на этом обожглись: код читал `rowCount`, удаление работало, а счётчик
 * всегда был 0 и строка в логе не печаталась никогда. Мок, придумавший
 * `{ rowCount }`, эту ошибку скрывал — поэтому здесь воспроизведена настоящая
 * форма, снятая с живого драйвера.
 */
function driverResult(count: number): unknown {
  const arr: unknown[] = []
  ;(arr as unknown as { count: number }).count = count
  return arr
}

mock.module("@replyra/db", () => ({
  db: {
    delete: (table: unknown) => ({
      where: async (w: unknown) => {
        deleteTable = table
        deleteWhere = w
        return driverResult(deleted)
      },
    }),
  },
  schema,
}))

/**
 * Журнал проверок склада пишется на каждый вопрос клиента о товаре, а
 * страница «Склад» смотрит не дальше 90 дней — старше этого строки удаляются.
 */
test("чистит журнал проверок склада старше срока хранения", async () => {
  deleted = 12
  deleteWhere = null
  const { pruneOldStockLookups } = await import("../src/services/prune")
  expect(await pruneOldStockLookups()).toBe(12)
  expect(deleteTable).toBe(schema.stockLookups)
  expect(deleteWhere).not.toBeNull()
  // Срок не короче самой длинной сводки на странице «Склад» (90 дней).
  expect(schema.STOCK_LOOKUP_RETENTION_DAYS).toBeGreaterThanOrEqual(90)
})

test("удаляет записи старше срока хранения и возвращает их число", async () => {
  deleted = 7
  const { pruneOldErrors, ERROR_RETENTION_DAYS } = await import("../src/services/prune")
  const n = await pruneOldErrors()
  expect(n).toBe(7)
  // Условие построено — значит удаление шло с фильтром по дате, а не всей таблицы.
  expect(deleteWhere).not.toBeNull()
  expect(ERROR_RETENTION_DAYS).toBeGreaterThanOrEqual(14)
})

test("срок хранения не бесконечный и не слишком короткий", async () => {
  const { ERROR_RETENTION_DAYS } = await import("../src/services/prune")
  // Меньше двух недель — потеряем контекст повторяющегося сбоя.
  expect(ERROR_RETENTION_DAYS).toBeGreaterThanOrEqual(14)
  // Больше квартала — таблица снова растёт без смысла.
  expect(ERROR_RETENTION_DAYS).toBeLessThanOrEqual(90)
})

test("сбой удаления не бросает наружу", async () => {
  mock.module("@replyra/db", () => ({
    db: {
      delete: (_t: unknown) => ({
        where: async () => {
          throw new Error("база недоступна")
        },
      }),
    },
    schema,
  }))
  const { pruneOldErrors } = await import("../src/services/prune")
  // Чистка — обслуживание, а не работа. Её падение не должно валить задачу
  // и попадать в те самые platform_errors, засоряя их собой же.
  expect(await pruneOldErrors()).toBe(0)
})
