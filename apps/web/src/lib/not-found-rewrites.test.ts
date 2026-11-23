import { describe, expect, test } from "bun:test"
import { getPathMatch } from "next/dist/shared/lib/router/utils/path-match"
import { getPosts } from "./blog"
import { notFoundRewrites } from "./not-found-rewrites"

const LOCALES = ["uz", "ru", "en"] as const
const rules = notFoundRewrites(LOCALES)

/** Куда Next перепишет путь (тем же сопоставлением, что и сам Next), или null. */
function rewrite(pathname: string): string | null {
  for (const rule of rules) {
    const params = getPathMatch(rule.source)(pathname)
    if (!params) continue
    return rule.destination.replace(/:(\w+)/g, (_, k: string) => String(params[k]))
  }
  return null
}

describe("notFoundRewrites — 404 уровня маршрута вместо пустого документа", () => {
  test("выдуманная статья уходит на путь без маршрута", () => {
    expect(rewrite("/ru/blog/qa-probe-nonexistent")).toBe("/ru/blog/qa-probe-nonexistent/404")
    expect(rewrite("/uz/blog/yoq-maqola")).toBe("/uz/blog/yoq-maqola/404")
  })

  test("настоящие статьи всех языков не трогаем", () => {
    for (const locale of LOCALES) {
      const posts = getPosts(locale)
      expect(posts.length).toBeGreaterThan(0)
      for (const p of posts) expect(rewrite(`/${locale}/blog/${p.slug}`)).toBeNull()
    }
  })

  test("список статей, картинки статей и сама страница блога — мимо", () => {
    const slug = getPosts("ru")[0].slug
    expect(rewrite("/ru/blog")).toBeNull()
    expect(rewrite(`/ru/blog/${slug}/opengraph-image`)).toBeNull()
    expect(rewrite("/ru/about")).toBeNull()
  })

  test("статья с заглавными — мимо: её переводит на строчные страница статьи", () => {
    expect(rewrite("/en/blog/Skolko-Stoit-Chat-Bot")).toBeNull()
  })

  test("корневой манифест приложения не перехватывается правилом 404", () => {
    expect(rewrite("/manifest.webmanifest")).toBeNull()
  })

  test("файл в корне, которого нет, — на путь без маршрута", () => {
    expect(rewrite("/wp-login.php")).toBe("/wp-login.php/404")
    expect(rewrite("/apple-touch-icon-precomposed.png")).toBe(
      "/apple-touch-icon-precomposed.png/404",
    )
  })

  test("обычные страницы и главная — мимо", () => {
    for (const p of ["/", "/ru", "/uz/app/dashboard", "/en/login"]) {
      expect(rewrite(p)).toBeNull()
    }
  })
})

describe("notFoundRewrites — навигация (RSC) не превращается в 404", () => {
  test("внутренние пути Vercel для RSC-запросов — мимо", () => {
    const slug = getPosts("en")[0].slug
    expect(rewrite("/ru.rsc")).toBeNull()
    expect(rewrite("/ru.prefetch.rsc")).toBeNull()
    expect(rewrite("/ru.segments")).toBeNull()
    expect(rewrite(`/en/blog/${slug}.rsc`)).toBeNull()
    expect(rewrite(`/en/blog/${slug}.prefetch.rsc`)).toBeNull()
    // Выдуманные файлы по-прежнему уходят на 404.
    expect(rewrite("/wp-login.php")).toBe("/wp-login.php/404")
  })

  test("каждое правило пропускает запросы с заголовком RSC", () => {
    for (const rule of rules) expect(rule.missing).toEqual([{ type: "header", key: "rsc" }])
  })
})
