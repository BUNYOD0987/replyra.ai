import { expect, test } from "bun:test"
import {
  BILLING_PERIOD_DAYS,
  PAID_PLANS,
  PLANS,
  VOICE_PLANS,
  fromTiyin,
  getPlan,
  planPriceTiyin,
  toTiyin,
} from "../src/plans"

test("PLANS has the expected ids", () => {
  expect(Object.keys(PLANS).sort()).toEqual(
    ["business", "enterprise", "free", "lite", "pro", "start"].sort(),
  )
})

test("paid plans exclude free and enterprise", () => {
  expect(PAID_PLANS).toEqual(["lite", "pro", "business"])
  expect(PAID_PLANS).not.toContain("free")
  expect(PAID_PLANS).not.toContain("enterprise")
})

test("business plan has the agreed price and quota", () => {
  expect(PLANS.business.priceUZS).toBe(2_490_000)
  expect(PLANS.business.messageQuota).toBe(15_000)
  expect(PLANS.business.popular).toBe(true)
})

test("lite plan has the agreed price and quota", () => {
  expect(PLANS.lite.priceUZS).toBe(149_000)
  expect(PLANS.lite.messageQuota).toBe(2_000)
})

test("pro plan has the agreed price and quota", () => {
  expect(PLANS.pro.priceUZS).toBe(790_000)
  expect(PLANS.pro.messageQuota).toBe(5_000)
})

test("free plan costs nothing and has a low quota", () => {
  expect(PLANS.free.priceUZS).toBe(0)
  expect(PLANS.free.messageQuota).toBe(500)
})

test("enterprise is unlimited (quota 0)", () => {
  expect(PLANS.enterprise.messageQuota).toBe(0)
})

test("getPlan resolves known ids and rejects unknown", () => {
  expect(getPlan("business")?.id).toBe("business")
  expect(getPlan("nonsense")).toBeUndefined()
})

test("toTiyin converts UZS to tiyin (×100)", () => {
  expect(toTiyin(1)).toBe(100)
  expect(toTiyin(790_000)).toBe(79_000_000)
  expect(toTiyin(2_490_000)).toBe(249_000_000)
})

test("fromTiyin is the inverse of toTiyin", () => {
  expect(fromTiyin(toTiyin(790_000))).toBe(790_000)
})

test("planPriceTiyin matches toTiyin(plan.priceUZS)", () => {
  expect(planPriceTiyin(PLANS.pro)).toBe(toTiyin(PLANS.pro.priceUZS))
})

test("every plan has 3 locales for name and features", () => {
  for (const plan of Object.values(PLANS)) {
    expect(plan.name).toHaveProperty("uz")
    expect(plan.name).toHaveProperty("ru")
    expect(plan.name).toHaveProperty("en")
    expect(plan.features.uz.length).toBeGreaterThan(0)
    expect(plan.features.ru.length).toBe(plan.features.uz.length)
    expect(plan.features.en.length).toBe(plan.features.uz.length)
  }
})

test("voice plans have per-minute pricing", () => {
  expect(VOICE_PLANS.length).toBeGreaterThanOrEqual(1)
  for (const v of VOICE_PLANS) {
    expect(v.pricePerMin).toBeGreaterThan(0)
    expect(v.minMinutes).toBeGreaterThan(0)
  }
})

test("billing period is 30 days", () => {
  expect(BILLING_PERIOD_DAYS).toBe(30)
})

/**
 * Название модели в карточке тарифа обязано совпадать с моделью, на которой
 * тариф реально работает.
 *
 * Ровно это и разъехалось: pro починили с несуществующей gemini-3.1-flash на
 * gemini-3-flash, а карточка продолжала обещать «Gemini Flash» без версии;
 * free и start называли «Gemini Flash-Lite» вместо «Gemini 3.1 Flash-Lite»,
 * а enterprise не называл модель вообще. Клиент платит за то, что написано на
 * карточке, поэтому расхождение здесь — это не опечатка, а обещание не того
 * товара.
 */
test("в каждой локали карточка называет ту модель, на которой тариф работает", () => {
  for (const plan of Object.values(PLANS)) {
    for (const [locale, features] of Object.entries(plan.features)) {
      const mentions = features.filter((f) => f.includes("Gemini"))
      expect(mentions.length, `${plan.id}/${locale}: модель не названа в карточке`).toBeGreaterThan(
        0,
      )
      for (const line of mentions) {
        expect(line, `${plan.id}/${locale}: «${line}» ≠ ${plan.modelLabel}`).toContain(
          plan.modelLabel,
        )
      }
    }
  }
})

test("getPlan не находит члены Object.prototype по id из запроса", () => {
  for (const id of ["constructor", "toString", "__proto__", "hasOwnProperty", "valueOf"]) {
    expect(getPlan(id)).toBeUndefined()
  }
  expect(getPlan("lite")?.id).toBe("lite")
})
