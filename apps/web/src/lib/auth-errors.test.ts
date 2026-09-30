import { expect, test } from "bun:test"
import { explainAuthError, waitParts } from "./auth-errors"

test("запирание по аккаунту: срок из ответа API, а не вечные 15 минут", () => {
  // QA 30.09: 11 неверных паролей → 429 {retryAfterSeconds: 30}, а форма
  // писала «попробуйте через 15 минут». Так ошибку отдаёт клиент better-auth:
  // тело ответа плюс статус.
  const locked = { status: 429, statusText: "", error: "too_many_attempts", retryAfterSeconds: 30 }
  expect(explainAuthError(locked, "login")).toEqual({
    kind: "alert",
    key: "rate_limit",
    waitSeconds: 30,
  })
  expect(explainAuthError({ status: 429, retryAfterSeconds: 900 }, "login")).toMatchObject({
    waitSeconds: 900,
  })
})

test("429 без срока в теле (лимит better-auth по адресу) — минута, его окно", () => {
  expect(explainAuthError({ status: 429, message: "Too many requests." }, "login")).toEqual({
    kind: "alert",
    key: "rate_limit",
    waitSeconds: 60,
  })
  expect(explainAuthError({ status: 429, retryAfterSeconds: "junk" }, "login")).toMatchObject({
    waitSeconds: 60,
  })
})

test("429 на регистрации — свой текст, без «входа в этот аккаунт»", () => {
  expect(explainAuthError({ status: 429 }, "signup")).toMatchObject({ key: "rate_limit_signup" })
})

test("пароль длиннее 100 символов — ошибка поля, а не «неверный email или пароль»", () => {
  expect(explainAuthError({ status: 400, code: "PASSWORD_TOO_LONG" }, "signup")).toEqual({
    kind: "field",
    field: "password",
    message: "passwordLong",
  })
  expect(explainAuthError({ status: 400, code: "PASSWORD_TOO_SHORT" }, "signup")).toEqual({
    kind: "field",
    field: "password",
    message: "passwordNew",
  })
})

test("закрытая регистрация — не «неверный пароль»", () => {
  expect(
    explainAuthError({ status: 400, code: "EMAIL_PASSWORD_SIGN_UP_DISABLED" }, "signup"),
  ).toEqual({ kind: "alert", key: "signup_closed" })
})

test("остальные причины разложены как раньше", () => {
  expect(explainAuthError({ status: 403, code: "USER_BANNED", message: "спам" }, "login")).toEqual({
    kind: "alert",
    key: "banned",
    detail: "спам",
  })
  expect(
    explainAuthError({ status: 422, code: "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL" }, "signup"),
  ).toMatchObject({ key: "email_taken" })
  expect(
    explainAuthError({ status: 401, code: "INVALID_EMAIL_OR_PASSWORD" }, "login"),
  ).toMatchObject({ key: "invalid_credentials" })
  expect(explainAuthError({ status: 500 }, "login")).toMatchObject({ key: "generic" })
})

test("срок словами: секунды до минуты, дальше минуты вверх", () => {
  expect(waitParts(30)).toEqual({ unit: "seconds", count: 30 })
  expect(waitParts(59)).toEqual({ unit: "seconds", count: 59 })
  expect(waitParts(60)).toEqual({ unit: "minutes", count: 1 })
  expect(waitParts(61)).toEqual({ unit: "minutes", count: 2 })
  expect(waitParts(900)).toEqual({ unit: "minutes", count: 15 })
})
