import { describe, expect, test } from "bun:test"
import { NextRequest } from "next/server"
import { proxy } from "./proxy"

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
