import { expect, test } from "bun:test"
import {
  BILLING_PERIODS,
  type BillingPeriodMonths,
  getPlan,
  isBillingPeriod,
  periodDiscountPct,
  periodPriceTiyin,
  periodPriceUZS,
} from "@replyra/shared"

// Pure pricing tests for billing periods — no DB, no network.
// biome-ignore lint/style/noNonNullAssertion: pro is a known plan in tests
const pro = getPlan("pro")! // 790_000 UZS / month

test("monthly period has no discount", () => {
  expect(periodPriceUZS(pro, 1)).toBe(790_000)
  expect(periodDiscountPct(1)).toBe(0)
})

test("3-month period is 10% off the 3-month total", () => {
  // 790_000 × 3 × 0.9 = 2_133_000
  expect(periodPriceUZS(pro, 3)).toBe(2_133_000)
  expect(periodDiscountPct(3)).toBe(10)
})

test("annual period is 20% off the 12-month total", () => {
  // 790_000 × 12 × 0.8 = 7_584_000
  expect(periodPriceUZS(pro, 12)).toBe(7_584_000)
  expect(periodDiscountPct(12)).toBe(20)
})

test("periodPriceTiyin is the UZS price × 100", () => {
  expect(periodPriceTiyin(pro, 12)).toBe(758_400_000)
})

test("isBillingPeriod accepts 1/3/12 only", () => {
  expect(isBillingPeriod(1)).toBe(true)
  expect(isBillingPeriod(3)).toBe(true)
  expect(isBillingPeriod(12)).toBe(true)
  expect(isBillingPeriod(6)).toBe(false)
  expect(isBillingPeriod(0)).toBe(false)
})

test("BILLING_PERIODS lists exactly 1, 3, 12 months", () => {
  const months: BillingPeriodMonths[] = BILLING_PERIODS.map((p) => p.months)
  expect(months).toEqual([1, 3, 12])
})
