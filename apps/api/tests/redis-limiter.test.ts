import { describe, expect, test } from "bun:test"
import { dailyCapForQuota } from "../src/lib/redis-limiter"

/**
 * Суточный потолок на виджет — ответ на находку аудита 31.07.2026: посторонний
 * выжигал месячную квоту магазина за минуты через публичный ключ виджета,
 * потому что лимит по посетителю ключевался значением из тела запроса.
 *
 * Здесь проверяется только арифметика потолка: она решает, мешает ли защита
 * живому магазину. Сам счётчик живёт в Redis и проверяется прогоном по API.
 */
describe("суточный потолок виджета", () => {
  test("бесплатный тариф: втрое больше естественного дневного темпа", () => {
    // 500 сообщений в месяц — это ~16 в сутки. Потолок обязан быть заметно
    // выше, иначе пара любопытных посетителей выглядит как атака.
    const cap = dailyCapForQuota(500)
    expect(cap).toBeGreaterThanOrEqual(50)
    expect(cap).toBeLessThan(500)
  })

  test("потолок растёт вместе с тарифом", () => {
    expect(dailyCapForQuota(5_000)).toBeGreaterThan(dailyCapForQuota(500))
    expect(dailyCapForQuota(15_000)).toBeGreaterThan(dailyCapForQuota(5_000))
  })

  test("ущерб ограничен: за сутки не сжечь больше половины месячной квоты", () => {
    for (const quota of [500, 5_000, 15_000]) {
      expect(dailyCapForQuota(quota)).toBeLessThanOrEqual(quota / 2)
    }
  })

  test("нижняя граница защищает мелкий тариф от ложных срабатываний", () => {
    expect(dailyCapForQuota(30)).toBe(50)
  })

  test("безлимитный тариф не запирается суточным потолком", () => {
    expect(dailyCapForQuota(0)).toBeGreaterThanOrEqual(10_000)
  })
})
