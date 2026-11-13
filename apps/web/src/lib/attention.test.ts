import { expect, test } from "bun:test"
import en from "../../messages/en.json"
import ru from "../../messages/ru.json"
import uz from "../../messages/uz.json"
import { agoParts, attentionIsStale, bellBadge } from "./attention"

test("число на колокольчике: ноль не показываем, больше девяти — «9+»", () => {
  expect(bellBadge(0)).toBeNull()
  expect(bellBadge(-2)).toBeNull()
  expect(bellBadge(Number.NaN)).toBeNull()
  expect(bellBadge(1)).toBe("1")
  expect(bellBadge(9)).toBe("9")
  expect(bellBadge(10)).toBe("9+")
  expect(bellBadge(140)).toBe("9+")
})

test("повторный запрос — не чаще раза в десять секунд", () => {
  expect(attentionIsStale(1000, 5000)).toBe(false)
  expect(attentionIsStale(1000, 11_000)).toBe(true)
  // Ещё ни разу не спрашивали.
  expect(attentionIsStale(0, Date.now())).toBe(true)
})

test("«сколько назад»: минуты, часы, дни; будущее и секунды — «только что»", () => {
  const now = new Date("2026-11-13T12:00:00Z")
  const at = (min: number) => new Date(now.getTime() - min * 60_000)
  expect(agoParts(at(0.5), now)).toEqual({ unit: "now", n: 0 })
  // Часы браузера отстают от сервера — событие «из будущего» не даёт минус.
  expect(agoParts(at(-3), now)).toEqual({ unit: "now", n: 0 })
  expect(agoParts(at(4), now)).toEqual({ unit: "min", n: 4 })
  expect(agoParts(at(59), now)).toEqual({ unit: "min", n: 59 })
  expect(agoParts(at(60), now)).toEqual({ unit: "hour", n: 1 })
  expect(agoParts(at(95), now)).toEqual({ unit: "hour", n: 1 })
  expect(agoParts(at(23 * 60 + 59), now)).toEqual({ unit: "hour", n: 23 })
  expect(agoParts(at(300 * 60), now)).toEqual({ unit: "day", n: 12 })
  // Строка ISO от API и объект Date от клиента API — одно и то же.
  expect(agoParts(at(4).toISOString(), now)).toEqual({ unit: "min", n: 4 })
})

test("слова для «сколько назад» есть на трёх языках", () => {
  for (const m of [ru, uz, en]) {
    for (const unit of ["now", "min", "hour", "day"] as const) {
      expect(m.topbar.bell.ago[unit].length).toBeGreaterThan(2)
    }
  }
})
