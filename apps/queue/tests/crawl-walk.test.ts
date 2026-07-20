import { expect, mock, test } from "bun:test"

/**
 * Multi-page crawling, without depending on somebody else's website being up.
 * A live site is the wrong fixture for this: it makes the test flaky (the last
 * attempt failed only because httpbin.org was returning 503) and it hammers a
 * third party on every CI run.
 */
const PAGES: Record<string, string> = {
  "https://shop.uz/": `<h1>Магазин</h1><p>Работаем ежедневно.</p>
    <a href="/delivery">Доставка</a><a href="/about#team">О нас</a>
    <a href="https://facebook.com/shop">Мы в соцсетях</a>`,
  "https://shop.uz/delivery": `<h1>Доставка</h1><p>По Ташкенту бесплатно от 150 000 сум.</p>
    <a href="/regions">Регионы</a>`,
  "https://shop.uz/about": "<h1>О нас</h1><p>Работаем с 2019 года.</p>",
  "https://shop.uz/regions": "<h1>Регионы</h1><p>Доставляем в Самарканд и Бухару.</p>",
}

const fetched: string[] = []
mock.module("@replyra/shared", () => ({
  safeFetch: async (url: string) => {
    fetched.push(url)
    const html = PAGES[url]
    if (!html) throw new Error("404")
    return new TextEncoder().encode(html)
  },
}))

const { crawlSite } = await import("../src/services/crawl")

test("walks internal links and collects every page's text", async () => {
  const res = await crawlSite("https://shop.uz/")

  expect(res.pages).toBe(4)
  expect(res.text).toContain("Работаем ежедневно")
  expect(res.text).toContain("бесплатно от 150 000 сум")
  expect(res.text).toContain("Работаем с 2019 года")
  // Depth 2: regions is reached only via delivery.
  expect(res.text).toContain("Самарканд и Бухару")
  // Each page is labelled with its URL so the agent can say where a fact came
  // from and the owner knows which page to fix.
  expect(res.text).toContain("## https://shop.uz/delivery")
  // The anchor link must be followed as the page itself, not skipped.
  expect(res.visited).toContain("https://shop.uz/about")
  // And nothing outside the customer's own site is ever requested.
  expect(fetched.some((u) => u.includes("facebook.com"))).toBe(false)
})

test("one dead page does not abort the whole import", async () => {
  PAGES["https://shop.uz/"] = `${PAGES["https://shop.uz/"]}<a href="/broken">Битая</a>`
  const res = await crawlSite("https://shop.uz/")
  expect(res.pages).toBe(4) // the broken one is skipped, the rest still land
  expect(res.text).toContain("Доставка")
})
