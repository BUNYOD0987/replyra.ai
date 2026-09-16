import { afterAll, beforeAll, expect, test } from "bun:test"
import { API_URL, cleanupByEmail, cookieValue, register, testEmail } from "./helpers"

let email: string
let cookie: string
let publicKey: string
let widgetId: string
let widgetAccent: string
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
  widgetId = widget.id
  widgetAccent = widget.accentColor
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

test("новый виджет — цвета «Мессенджера», а цвет принимается только как #rrggbb", async () => {
  expect(widgetAccent).toBe("#121613")
  const patch = (accentColor: string) =>
    fetch(`${API_URL}/widgets/${widgetId}`, {
      method: "PATCH",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ accentColor }),
    })
  // Цвет уходит в стили виджета на сайте клиента: строка вроде «red;}…»
  // ломала бы вёрстку чужой страницы.
  expect((await patch("red;} .x{display:none")).status).toBe(422)
  const ok = await patch("#2563eb")
  expect(ok.status).toBe(200)
  const cfg = await fetch(`${API_URL}/widget/${publicKey}/config`, {
    headers: { origin: ORIGIN },
  }).then((r) => r.json())
  expect(cfg.accentColor).toBe("#2563eb")
})

test("на светлом цвете виджет пишет тёмным, пока настройки не пришли — кнопки нет", async () => {
  const js = await fetch(`${API_URL}/widget/embed.js`).then((r) => r.text())
  expect(js).toContain("function ink(hex)")
  expect(js).toContain("z-index:2147483000;display:none")
  expect(js).not.toContain("#d8a13a")
})

/**
 * «мой магазин пекарня» в поле доменов сохранялся с ответом 200: кабинет
 * переставал предупреждать о пустом списке, а сервер считал список пустым и
 * отвечал любому сайту. Теперь мусор не сохраняется и называется в ответе.
 */
test("мусор в разрешённых доменах не сохраняется, валидный домен — сохраняется", async () => {
  const patch = (allowedOrigins: string) =>
    fetch(`${API_URL}/widgets/${widgetId}`, {
      method: "PATCH",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ allowedOrigins }),
    })
  const bad = await patch("мой магазин пекарня")
  expect(bad.status).toBe(400)
  expect(await bad.json()).toEqual({ error: "invalid_origins", invalid: ["мой магазин пекарня"] })

  // Прежний список остался на месте: чужой сайт не пускаем, свой — пускаем.
  const config = (origin: string) =>
    fetch(`${API_URL}/widget/${publicKey}/config`, { headers: { origin } })
  expect((await config("https://evil.example.com")).status).toBe(403)
  expect((await config(ORIGIN)).status).toBe(200)

  // Пустые куски между запятыми выбрасываются, запись владельца — как есть.
  const ok = await patch(" shop-baraka.uz ,, www.shop-baraka.uz")
  expect(ok.status).toBe(200)
  expect((await ok.json()).allowedOrigins).toBe("shop-baraka.uz, www.shop-baraka.uz")
})
