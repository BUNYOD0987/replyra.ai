import { expect, test } from "bun:test";
import {
  PLANS,
  PAID_PLANS,
  VOICE_PLANS,
  getPlan,
  toTiyin,
  fromTiyin,
  planPriceTiyin,
  BILLING_PERIOD_DAYS,
} from "../src/plans";

test("PLANS has the expected ids", () => {
  expect(Object.keys(PLANS).sort()).toEqual(
    ["business", "enterprise", "free", "pro", "start"].sort(),
  );
});

test("paid plans exclude free and enterprise", () => {
  expect(PAID_PLANS).toEqual(["pro", "business"]);
  expect(PAID_PLANS).not.toContain("free");
  expect(PAID_PLANS).not.toContain("enterprise");
});

test("business plan has the agreed price and quota", () => {
  expect(PLANS.business.priceUZS).toBe(2_490_000);
  expect(PLANS.business.messageQuota).toBe(15_000);
  expect(PLANS.business.popular).toBe(true);
});

test("pro plan has the agreed price and quota", () => {
  expect(PLANS.pro.priceUZS).toBe(790_000);
  expect(PLANS.pro.messageQuota).toBe(5_000);
});

test("free plan costs nothing and has a low quota", () => {
  expect(PLANS.free.priceUZS).toBe(0);
  expect(PLANS.free.messageQuota).toBe(500);
});

test("enterprise is unlimited (quota 0)", () => {
  expect(PLANS.enterprise.messageQuota).toBe(0);
});

test("getPlan resolves known ids and rejects unknown", () => {
  expect(getPlan("business")?.id).toBe("business");
  expect(getPlan("nonsense")).toBeUndefined();
});

test("toTiyin converts UZS to tiyin (×100)", () => {
  expect(toTiyin(1)).toBe(100);
  expect(toTiyin(790_000)).toBe(79_000_000);
  expect(toTiyin(2_490_000)).toBe(249_000_000);
});

test("fromTiyin is the inverse of toTiyin", () => {
  expect(fromTiyin(toTiyin(790_000))).toBe(790_000);
});

test("planPriceTiyin matches toTiyin(plan.priceUZS)", () => {
  expect(planPriceTiyin(PLANS.pro)).toBe(toTiyin(PLANS.pro.priceUZS));
});

test("every plan has 3 locales for name and features", () => {
  for (const plan of Object.values(PLANS)) {
    expect(plan.name).toHaveProperty("uz");
    expect(plan.name).toHaveProperty("ru");
    expect(plan.name).toHaveProperty("en");
    expect(plan.features.uz.length).toBeGreaterThan(0);
    expect(plan.features.ru.length).toBe(plan.features.uz.length);
    expect(plan.features.en.length).toBe(plan.features.uz.length);
  }
});

test("voice plans have per-minute pricing", () => {
  expect(VOICE_PLANS.length).toBeGreaterThanOrEqual(1);
  for (const v of VOICE_PLANS) {
    expect(v.pricePerMin).toBeGreaterThan(0);
    expect(v.minMinutes).toBeGreaterThan(0);
  }
});

test("billing period is 30 days", () => {
  expect(BILLING_PERIOD_DAYS).toBe(30);
});
