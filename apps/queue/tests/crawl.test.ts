import { expect, test } from "bun:test"
import { extractLinks, htmlToText } from "../src/services/crawl"

test("strips the furniture and keeps the business content", () => {
  const html = `
    <html><head><style>.a{color:red}</style><script>alert(1)</script></head>
    <body>
      <nav><a href="/menu">Меню</a></nav>
      <h1>Кофейня «Чорсу»</h1>
      <p>Капучино — 27&nbsp;500 сум.</p>
      <p>Работаем с 08:00 до 23:00.</p>
      <footer>© 2026</footer>
    </body></html>`
  const text = htmlToText(html)

  expect(text).toContain("Кофейня «Чорсу»")
  expect(text).toContain("Капучино — 27 500 сум.")
  expect(text).toContain("08:00 до 23:00")
  // Script, style, nav and footer are noise that would otherwise be embedded
  // and retrieved as if it were an answer.
  expect(text).not.toContain("alert(1)")
  expect(text).not.toContain("color:red")
  expect(text).not.toContain("© 2026")
})

test("keeps block boundaries so sentences don't fuse across tags", () => {
  const text = htmlToText("<p>Доставка бесплатна</p><p>Бронь за 90 минут</p>")
  expect(text).toContain("Доставка бесплатна")
  expect(text).toContain("Бронь за 90 минут")
  expect(text).not.toContain("бесплатнаБронь")
})

test("follows only same-origin links", () => {
  const base = new URL("https://shop.uz/")
  const html = `
    <a href="/about">О нас</a>
    <a href="https://shop.uz/delivery">Доставка</a>
    <a href="https://evil.com/steal">Чужой сайт</a>
    <a href="//cdn.other.net/x">Протокол-относительная чужая</a>
    <a href="mailto:a@b.uz">Почта</a>
    <a href="/logo.png">Картинка</a>
    <a href="/wp-admin/">Админка</a>`
  const links = extractLinks(html, base)

  expect(links).toContain("https://shop.uz/about")
  expect(links).toContain("https://shop.uz/delivery")
  // A crawl that wanders off-site is a crawl of the internet, and none of it
  // is the customer's business.
  expect(links.some((l) => l.includes("evil.com"))).toBe(false)
  expect(links.some((l) => l.includes("cdn.other.net"))).toBe(false)
  expect(links.some((l) => l.startsWith("mailto:"))).toBe(false)
  // Assets and admin paths only burn the page budget.
  expect(links.some((l) => l.endsWith(".png"))).toBe(false)
  expect(links.some((l) => l.includes("wp-admin"))).toBe(false)
})

test("drops the fragment so one page isn't crawled once per anchor", () => {
  const links = extractLinks('<a href="/menu#drinks">x</a>', new URL("https://shop.uz/"))
  expect(links).toEqual(["https://shop.uz/menu"])
})

test("survives malformed href without throwing", () => {
  const links = extractLinks(
    '<a href="http://[bad">x</a><a href="/ok">y</a>',
    new URL("https://shop.uz/"),
  )
  expect(links).toEqual(["https://shop.uz/ok"])
})
