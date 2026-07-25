import { afterAll, beforeAll, expect, test } from "bun:test"
import { API_URL, cleanupByEmail, cookieValue, register, testEmail } from "./helpers"

let email: string
let cookie: string
let publicKey: string
const ORIGIN = "https://shop-baraka.uz"

beforeAll(async () => {
  email = testEmail()
  const reg = await register(email)
  cookie = cookieValue(reg.cookie)
  const agent = await fetch(`${API_URL}/agents`, {
    method: "POST",
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify({ name: "Виджет", language: "ru" }),
  }).then((r) => r.json())
  const widget = await fetch(`${API_URL}/widgets`, {
    method: "POST",
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify({ agentId: agent.id, allowedOrigins: "shop-baraka.uz" }),
  }).then((r) => r.json())
  publicKey = widget.publicKey
})

afterAll(async () => {
  await cleanupByEmail(email)
})

/**
 * Отказ сервера — это НЕ «что-то сломалось».
 *
 * У владельца кончились сообщения, агента поставили на паузу, посетитель пишет
 * слишком часто — раньше всё это скрипт виджета показывал одним значком «⚠».
 * Человек на сайте магазина не понимал, что произошло, и уходил, хотя на
 * странице цен обещано обратное: «Лимит закончился — агент вежливо передаст
 * диалог вам». Тексты едут вместе с конфигом: скрипт живёт на чужом сайте и
 * наших локалей не видит.
 */
test("конфиг виджета отдаёт тексты отказов на языке агента", async () => {
  const res = await fetch(`${API_URL}/widget/${publicKey}/config`, {
    headers: { origin: ORIGIN },
  })
  expect(res.status).toBe(200)
  const cfg = await res.json()
  for (const kind of ["quota", "busy", "paused", "generic"] as const) {
    expect(typeof cfg.errors?.[kind]).toBe("string")
    expect(cfg.errors[kind].length).toBeGreaterThan(10)
  }
  // Язык агента — русский, значит и отказы по-русски.
  expect(/[а-яА-Я]/.test(cfg.errors.quota)).toBe(true)
})

test("скрипт виджета переводит коды отказов в тексты, а не в значок", async () => {
  const js = await fetch(`${API_URL}/widget/embed.js`).then((r) => r.text())
  // Раньше здесь был единственный «⚠» на все случаи жизни.
  expect(js).toContain("res.status === 402")
  expect(js).toContain("errs[m] || errs.generic")
  expect(js).not.toContain("\\u26a0")
})
