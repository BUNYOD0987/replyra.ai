import { expect, test } from "bun:test";
import { toDbTemperature, toSliderTemperature } from "./temperature";

test("toSliderTemperature maps DB 0-100 to slider 0-1", () => {
  expect(toSliderTemperature(70)).toBe(0.7);
  expect(toSliderTemperature(30)).toBe(0.3);
  expect(toSliderTemperature(0)).toBe(0);
  expect(toSliderTemperature(100)).toBe(1);
});

test("toSliderTemperature clamps out-of-range DB values", () => {
  expect(toSliderTemperature(150)).toBe(1);
  expect(toSliderTemperature(-10)).toBe(0);
});

test("toDbTemperature maps slider 0-1 to DB integer 0-100", () => {
  // 0.7 * 100 === 70.00000000000001 in JS floats; must round to int
  expect(toDbTemperature(0.7)).toBe(70);
  expect(toDbTemperature(0.3)).toBe(30);
  expect(toDbTemperature(0)).toBe(0);
  expect(toDbTemperature(1)).toBe(100);
});

test("toDbTemperature clamps out-of-range slider values", () => {
  expect(toDbTemperature(1.5)).toBe(100);
  expect(toDbTemperature(-0.2)).toBe(0);
});

test("round-trips are stable at every slider step", () => {
  for (let db = 0; db <= 100; db += 10) {
    expect(toDbTemperature(toSliderTemperature(db))).toBe(db);
  }
});
