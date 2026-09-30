import { routing } from "@/i18n/routing"
import { getPosts } from "@/lib/blog"
import { type LegalDoc, getLegal } from "@/lib/legal"
import { SITE_URL, hreflangAlternates } from "@/lib/seo"
import type { MetadataRoute } from "next"

const BASE = SITE_URL

const LEGAL_DOCS: LegalDoc[] = ["privacy", "terms", "data-deletion"]

/**
 * lastmod — только там, где известна настоящая дата изменения.
 *
 * Раньше у всех статичных страниц стояло время сборки: каждый деплой сообщал
 * поисковику, что изменилось всё, и Google переставал верить lastmod сайта
 * целиком, включая честные даты статей. Теперь у документов — `updated` из
 * их фронтматтера, у списка статей — дата самой свежей, у статьи — её дата.
 * Главной, «О нас» и «Контактам» взять дату неоткуда, и lastmod у них нет:
 * поле необязательное, а неверное хуже отсутствующего.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  // Статьи собираем ДЛЯ КАЖДОЙ локали отдельно: набор может отличаться, когда
  // перевода ещё нет. Общий список приводил бы к записям в карте сайта на
  // страницы, которых в этой локали не существует.
  return routing.locales.flatMap((locale) => {
    const posts = getPosts(locale)
    const pages: { path: string; lastModified?: string }[] = [
      { path: "" },
      { path: "/about" },
      { path: "/contacts" },
      // getPosts сортирует от новых к старым.
      { path: "/blog", lastModified: posts[0]?.date },
      ...LEGAL_DOCS.map((doc) => ({
        path: `/${doc}`,
        lastModified: getLegal(doc, locale).updated,
      })),
      ...posts.map((p) => ({ path: `/blog/${p.slug}`, lastModified: p.date })),
    ]

    return pages.map((e) => ({
      url: `${BASE}/${locale}${e.path}`,
      ...(e.lastModified ? { lastModified: e.lastModified } : {}),
      changeFrequency: e.path === "" ? ("weekly" as const) : ("monthly" as const),
      priority: e.path === "" ? (locale === routing.defaultLocale ? 1 : 0.8) : 0.6,
      alternates: { languages: hreflangAlternates(e.path) },
    }))
  })
}
