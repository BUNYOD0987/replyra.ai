import { describe, expect, test } from "bun:test"
import fs from "node:fs"
import path from "node:path"
import sitemap from "@/app/sitemap"
import matter from "gray-matter"
import { SITE_URL, buildPageMetadata, hreflangAlternates } from "./seo"

const entries = sitemap()

/** Путь без SITE_URL и локали: `https://…/ru/blog/x` → `/blog/x`. */
const pathOf = (url: string) => url.slice(SITE_URL.length).replace(/^\/(uz|ru|en)/, "")

describe("hreflang — один набор на <head> и sitemap.xml", () => {
  test("три локали и x-default на узбекскую версию", () => {
    expect(hreflangAlternates("/about")).toEqual({
      uz: `${SITE_URL}/uz/about`,
      ru: `${SITE_URL}/ru/about`,
      en: `${SITE_URL}/en/about`,
      "x-default": `${SITE_URL}/uz/about`,
    })
  })

  test("у главной x-default — /uz, а не адрес без локали с редиректом", () => {
    expect(hreflangAlternates("")["x-default"]).toBe(`${SITE_URL}/uz`)
  })

  test("<head> страницы берёт тот же набор", () => {
    const meta = buildPageMetadata({ locale: "ru", path: "/terms", title: "t", description: "d" })
    expect(meta.alternates?.languages).toEqual(hreflangAlternates("/terms"))
  })

  test("у каждой записи карты сайта есть x-default и он совпадает с <head>", () => {
    for (const e of entries) {
      expect(e.alternates?.languages).toEqual(hreflangAlternates(pathOf(e.url)))
    }
  })
})

describe("sitemap.xml — lastmod", () => {
  const legalUpdated = (doc: string, locale: string) =>
    matter(
      fs.readFileSync(path.join(process.cwd(), "content/legal", `${doc}.${locale}.mdx`), "utf8"),
    ).data.updated

  test("у документов — дата updated из их фронтматтера", () => {
    for (const doc of ["privacy", "terms", "data-deletion"]) {
      for (const locale of ["uz", "ru", "en"]) {
        const e = entries.find((x) => x.url === `${SITE_URL}/${locale}/${doc}`)
        expect(e?.lastModified).toBe(legalUpdated(doc, locale))
      }
    }
  })

  test("у главной, «О нас» и «Контактов» lastmod нет — настоящей даты взять неоткуда", () => {
    for (const p of ["", "/about", "/contacts"]) {
      const e = entries.find((x) => x.url === `${SITE_URL}/ru${p}`)
      expect(e).toBeDefined()
      expect(e?.lastModified).toBeUndefined()
    }
  })

  test("у списка статей — дата самой свежей статьи", () => {
    const e = entries.find((x) => x.url === `${SITE_URL}/ru/blog`)
    const posts = entries.filter((x) => x.url.startsWith(`${SITE_URL}/ru/blog/`))
    const newest = posts
      .map((x) => String(x.lastModified))
      .sort()
      .at(-1)
    expect(e?.lastModified).toBe(newest)
  })

  test("ни одной даты сборки: все lastmod — календарные даты из контента", () => {
    // Раньше тут было new Date() на момент сборки — у 21 записи сразу.
    for (const e of entries) {
      if (e.lastModified === undefined) continue
      expect(String(e.lastModified)).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    }
  })
})
