import { describe, expect, test } from "bun:test"
import {
  LOW_STOCK_MAX as SERVER_LOW_STOCK_MAX,
  STOCK_WINDOWS as SERVER_WINDOWS,
  parseStockWindow,
} from "../../../api/src/services/stock-monitor"
import en from "../../messages/en.json"
import ru from "../../messages/ru.json"
import uz from "../../messages/uz.json"
import { LOW_STOCK_MAX, STOCK_WINDOWS, errorKey, foundPercent, parseWindow } from "./warehouse"

describe("страница «Склад» и сервер согласны", () => {
  test("окна сводки и порог «заканчивается» совпадают", () => {
    expect([...STOCK_WINDOWS]).toEqual([...SERVER_WINDOWS])
    expect(LOW_STOCK_MAX).toBe(SERVER_LOW_STOCK_MAX)
  })

  test("окно из адреса разбирается так же, как на сервере", () => {
    for (const raw of ["7", "30", "90", "365", "abc", "", undefined]) {
      expect(parseWindow(raw)).toBe(parseStockWindow(raw))
    }
  })

  test("у каждого окна есть подпись на трёх языках", () => {
    for (const m of [ru, uz, en]) {
      for (const d of STOCK_WINDOWS) {
        expect(m.warehouseB.period[`d${d}`].length).toBeGreaterThan(2)
      }
    }
  })
})

describe("объяснение отказа склада", () => {
  test("знакомый код — своё объяснение, незнакомый — общая фраза, а не сырой код", () => {
    expect(errorKey("invalid_key")).toBe("invalid_key")
    expect(errorKey("rate_limited")).toBe("rate_limited")
    expect(errorKey("bad_address")).toBe("other")
    expect(errorKey(null)).toBe("other")
    expect(errorKey(undefined)).toBe("other")
  })

  test("на каждый ключ есть текст на трёх языках", () => {
    for (const m of [ru, uz, en]) {
      for (const key of [
        "invalid_key",
        "forbidden",
        "rate_limited",
        "unavailable",
        "other",
      ] as const) {
        expect(m.warehouseB.errors[key].length).toBeGreaterThan(10)
      }
    }
  })
})

test("доля найденного: без проверок — не ноль процентов, а «нечего считать»", () => {
  expect(foundPercent(8, 10)).toBe(80)
  expect(foundPercent(1, 3)).toBe(33)
  expect(foundPercent(0, 5)).toBe(0)
  expect(foundPercent(0, 0)).toBeNull()
})
