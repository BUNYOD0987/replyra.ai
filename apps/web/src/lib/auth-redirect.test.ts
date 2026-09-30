import { expect, test } from "bun:test"
import {
  DEFAULT_AFTER_LOGIN,
  isAppPath,
  loginPath,
  nextAfterLogin,
  safeNextPath,
  stripLocalePrefix,
} from "./auth-redirect"

const LOCALES = ["uz", "ru", "en"] as const

test("isAppPath matches locale-prefixed /app routes", () => {
  expect(isAppPath("/uz/app", LOCALES)).toBe(true)
  expect(isAppPath("/uz/app/dashboard", LOCALES)).toBe(true)
  expect(isAppPath("/en/app/agents/123/edit", LOCALES)).toBe(true)
})

test("isAppPath rejects non-app and lookalike routes", () => {
  expect(isAppPath("/uz/apple", LOCALES)).toBe(false)
  expect(isAppPath("/uz/application", LOCALES)).toBe(false)
  expect(isAppPath("/uz/login", LOCALES)).toBe(false)
  // no locale prefix: next-intl middleware redirects to /uz/... first,
  // and the guard runs again on the prefixed URL
  expect(isAppPath("/app/dashboard", LOCALES)).toBe(false)
})

test("stripLocalePrefix removes exactly one leading locale segment", () => {
  expect(stripLocalePrefix("/uz/app/agents", LOCALES)).toBe("/app/agents")
  expect(stripLocalePrefix("/ru", LOCALES)).toBe("/")
  expect(stripLocalePrefix("/app/agents", LOCALES)).toBe("/app/agents")
  expect(stripLocalePrefix("/uzbek/app", LOCALES)).toBe("/uzbek/app")
})

test("safeNextPath accepts only same-origin absolute paths", () => {
  expect(safeNextPath("/app/agents")).toBe("/app/agents")
  expect(safeNextPath("/app/agents?tab=1")).toBe("/app/agents?tab=1")
})

test("safeNextPath falls back on unsafe or missing values", () => {
  expect(safeNextPath(null)).toBe(DEFAULT_AFTER_LOGIN)
  expect(safeNextPath(undefined)).toBe(DEFAULT_AFTER_LOGIN)
  expect(safeNextPath("")).toBe(DEFAULT_AFTER_LOGIN)
  expect(safeNextPath("app/agents")).toBe(DEFAULT_AFTER_LOGIN)
  expect(safeNextPath("https://evil.com")).toBe(DEFAULT_AFTER_LOGIN)
  // protocol-relative — the open-redirect vector
  expect(safeNextPath("//evil.com")).toBe(DEFAULT_AFTER_LOGIN)
  // backslash variant browsers normalize to //
  expect(safeNextPath("/\\evil.com")).toBe(DEFAULT_AFTER_LOGIN)
})

test("loginPath keeps the page to return to, encoded like URL.searchParams", () => {
  expect(loginPath("ru", "/ru/app/dashboard", LOCALES)).toBe("/ru/login?next=%2Fapp%2Fdashboard")
  expect(loginPath("uz", "/uz/app/agents/42/playground", LOCALES)).toBe(
    "/uz/login?next=%2Fapp%2Fagents%2F42%2Fplayground",
  )
  // Тот же адрес, что proxy строил через URL.searchParams.set.
  const viaUrl = new URL("/ru/login", "https://example.test")
  viaUrl.searchParams.set("next", "/app/dashboard")
  expect(loginPath("ru", "/ru/app/dashboard", LOCALES)).toBe(viaUrl.pathname + viaUrl.search)
})

test("loginPath falls back to the bare form for unknown or non-cabinet paths", () => {
  expect(loginPath("ru", null, LOCALES)).toBe("/ru/login")
  expect(loginPath("ru", undefined, LOCALES)).toBe("/ru/login")
  expect(loginPath("en", "/en/pricing", LOCALES)).toBe("/en/login")
})

test("loginPath keeps the query: the dialog from a Telegram alert survives the login", () => {
  expect(loginPath("ru", "/ru/app/conversations?open=abc", LOCALES)).toBe(
    "/ru/login?next=%2Fapp%2Fconversations%3Fopen%3Dabc",
  )
  expect(loginPath("uz", "/uz/app/billing?plan=lite&period=12", LOCALES)).toBe(
    "/uz/login?next=%2Fapp%2Fbilling%3Fplan%3Dlite%26period%3D12",
  )
  // Пустой «?» — не строка запроса.
  expect(loginPath("ru", "/ru/app/dashboard?", LOCALES)).toBe("/ru/login?next=%2Fapp%2Fdashboard")
  // Кабинет определяется по пути, не по запросу.
  expect(loginPath("ru", "/ru/pricing?next=/ru/app", LOCALES)).toBe("/ru/login")
  // Форма входа читает next через URLSearchParams — и получает путь с запросом.
  const next = new URL(
    loginPath("ru", "/ru/app/conversations?open=abc&x=1", LOCALES),
    "https://example.test",
  ).searchParams.get("next")
  expect(next).toBe("/app/conversations?open=abc&x=1")
  expect(safeNextPath(next)).toBe("/app/conversations?open=abc&x=1")
})

test("nextAfterLogin drops a locale prefix so the router adds the chosen one", () => {
  expect(nextAfterLogin("/ru/app/billing", LOCALES)).toBe("/app/billing")
  expect(nextAfterLogin("/ru/app/conversations?open=abc", LOCALES)).toBe(
    "/app/conversations?open=abc",
  )
  expect(nextAfterLogin("/uz", LOCALES)).toBe("/")
  // Обычный next (без локали) — как есть.
  expect(nextAfterLogin("/app/workflow?agentId=1", LOCALES)).toBe("/app/workflow?agentId=1")
  // Похожее на локаль, но не локаль.
  expect(nextAfterLogin("/uzbek/app", LOCALES)).toBe("/uzbek/app")
  // Защита от open-redirect сохраняется и после снятия префикса.
  expect(nextAfterLogin("//evil.com", LOCALES)).toBe(DEFAULT_AFTER_LOGIN)
  expect(nextAfterLogin("/ru//evil.com", LOCALES)).toBe(DEFAULT_AFTER_LOGIN)
  expect(nextAfterLogin("/ru/\\evil.com", LOCALES)).toBe(DEFAULT_AFTER_LOGIN)
  expect(nextAfterLogin(null, LOCALES)).toBe(DEFAULT_AFTER_LOGIN)
})
