import { expect, test } from "bun:test";
import { pctDelta } from "../src/services/metrics";

test("pctDelta computes rounded percent change", () => {
  expect(pctDelta(120, 100)).toBe(20);
  expect(pctDelta(80, 100)).toBe(-20);
});

test("pctDelta returns 0 when previous is 0 (no divide-by-zero)", () => {
  expect(pctDelta(50, 0)).toBe(0);
});
