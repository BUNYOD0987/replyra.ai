import { expect, test } from "bun:test";
import {
  DEFAULT_AFTER_LOGIN,
  isAppPath,
  safeNextPath,
  stripLocalePrefix,
} from "./auth-redirect";

const LOCALES = ["uz", "ru", "en"] as const;

test("isAppPath matches locale-prefixed /app routes", () => {
  expect(isAppPath("/uz/app", LOCALES)).toBe(true);
  expect(isAppPath("/uz/app/dashboard", LOCALES)).toBe(true);
  expect(isAppPath("/en/app/agents/123/edit", LOCALES)).toBe(true);
});

test("isAppPath rejects non-app and lookalike routes", () => {
  expect(isAppPath("/uz/apple", LOCALES)).toBe(false);
  expect(isAppPath("/uz/application", LOCALES)).toBe(false);
  expect(isAppPath("/uz/login", LOCALES)).toBe(false);
  // no locale prefix: next-intl middleware redirects to /uz/... first,
  // and the guard runs again on the prefixed URL
  expect(isAppPath("/app/dashboard", LOCALES)).toBe(false);
});

test("stripLocalePrefix removes exactly one leading locale segment", () => {
  expect(stripLocalePrefix("/uz/app/agents", LOCALES)).toBe("/app/agents");
  expect(stripLocalePrefix("/ru", LOCALES)).toBe("/");
  expect(stripLocalePrefix("/app/agents", LOCALES)).toBe("/app/agents");
  expect(stripLocalePrefix("/uzbek/app", LOCALES)).toBe("/uzbek/app");
});

test("safeNextPath accepts only same-origin absolute paths", () => {
  expect(safeNextPath("/app/agents")).toBe("/app/agents");
  expect(safeNextPath("/app/agents?tab=1")).toBe("/app/agents?tab=1");
});

test("safeNextPath falls back on unsafe or missing values", () => {
  expect(safeNextPath(null)).toBe(DEFAULT_AFTER_LOGIN);
  expect(safeNextPath(undefined)).toBe(DEFAULT_AFTER_LOGIN);
  expect(safeNextPath("")).toBe(DEFAULT_AFTER_LOGIN);
  expect(safeNextPath("app/agents")).toBe(DEFAULT_AFTER_LOGIN);
  expect(safeNextPath("https://evil.com")).toBe(DEFAULT_AFTER_LOGIN);
  // protocol-relative — the open-redirect vector
  expect(safeNextPath("//evil.com")).toBe(DEFAULT_AFTER_LOGIN);
  // backslash variant browsers normalize to //
  expect(safeNextPath("/\\evil.com")).toBe(DEFAULT_AFTER_LOGIN);
});
