import { describe, expect, test } from "bun:test"
import { NextRequest } from "next/server"
import { config, proxy } from "./proxy"

function run(path: string, headers: Record<string, string> = {}) {
  return proxy(new NextRequest(new URL(path, "https://replyra.test"), { headers }))
}

test("без сессии вход сохраняет строку запроса: диалог из оповещения не теряется", () => {
  const res = run("/ru/app/conversations?open=abc")
  expect(res.status).toBe(307)
  expect(new URL(res.headers.get("location") ?? "").pathname).toBe("/ru/login")
  expect(new URL(res.headers.get("location") ?? "").searchParams.get("next")).toBe(
    "/app/conversations?open=abc",
  )
})

test("путь со строкой запроса уходит рендереру — для redirectToLogin в layout", () => {
  const res = run("/ru/app/workflow?agentId=42", { cookie: "replyra.session_token=x" })
  const keys = (res.headers.get("x-middleware-override-headers") ?? "").split(",")
  expect(keys).toContain("x-replyra-path")
  expect(res.headers.get("x-middleware-request-x-replyra-path")).toBe("/ru/app/workflow?agentId=42")
})

test("матчер исключает /status: редиректа на локаль у публичной страницы статуса нет", () => {
  // proxy() вызывают без учёта matcher — matcher фильтрует на уровне Next.
  // Поэтому проверяем сам шаблон: /status мимо прокси, обычные пути — внутри.
  const matches = (path: string) => new RegExp(`^${config.matcher[0]}$`).test(path)
  expect(matches("/status")).toBe(false)
  expect(matches("/ru")).toBe(true)
  // Исключение по префиксу: /statusx тоже мимо прокси — и так и должно быть,
  // это несуществующий адрес, 404 отдаст not-found.tsx без редиректа на локаль.
  expect(matches("/statusx")).toBe(false)
})

test("служебные заголовки остаются заголовками запроса, а не ответа", () => {
  const res = run("/ru")
  const keys = (res.headers.get("x-middleware-override-headers") ?? "").split(",")
  // Заголовок next-intl попадает в общий список: иначе Next отдаёт его наружу
  // как `x-middleware-request-x-next-intl-locale`, а до рендерера он не доезжает.
  expect(keys).toContain("x-next-intl-locale")
  expect(res.headers.get("x-middleware-request-x-next-intl-locale")).toBe("ru")
  for (const name of res.headers.keys()) {
    if (!name.startsWith("x-middleware-request-")) continue
    expect(keys).toContain(name.slice("x-middleware-request-".length))
  }
  // Путь нужен только в запросе (страница 404 и вход) — в ответе его нет.
  expect(res.headers.get("x-replyra-path")).toBeNull()
  // CSP — в ответе, как и раньше.
  expect(res.headers.get("content-security-policy")).toContain("nonce-")
})

const request = (url: string, headers: Record<string, string> = {}) =>
  new NextRequest(url, { headers: { "accept-language": "ru", ...headers } })

describe("proxy — hreflang", () => {
  test("заголовка Link с языковыми версиями нет: их объявляют <head> и sitemap.xml", () => {
    // next-intl по умолчанию ставил Link на каждый ответ, и его x-default
    // (адрес без локали, 307) расходился с <head> и картой сайта (/uz/…).
    for (const path of ["/ru/about", "/uz", "/en/blog/skolko-stoit-chat-bot"]) {
      const res = proxy(request(`https://replyra.flexart.app${path}`))
      expect(res.headers.get("link") ?? "").not.toContain("hreflang")
    }
  })
})
