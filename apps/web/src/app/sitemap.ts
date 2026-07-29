import { routing } from "@/i18n/routing"
import { getPosts } from "@/lib/blog"
import { SITE_URL } from "@/lib/seo"
import type { MetadataRoute } from "next"

const BASE = SITE_URL

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date()
  const staticPages: { path: string; lastModified: Date }[] = [
    "",
    "/about",
    "/contacts",
    "/blog",
    "/privacy",
    "/terms",
    "/data-deletion",
  ].map((p) => ({ path: p, lastModified: now }))

  // Статьи собираем ДЛЯ КАЖДОЙ локали отдельно: набор может отличаться, когда
  // перевода ещё нет. Общий список приводил бы к записям в карте сайта на
  // страницы, которых в этой локали не существует.
  return routing.locales.flatMap((locale) =>
    [
      ...staticPages,
      ...getPosts(locale).map((p) => ({
        path: `/blog/${p.slug}`,
        lastModified: new Date(p.date),
      })),
    ].map((e) => ({
      url: `${BASE}/${locale}${e.path}`,
      lastModified: e.lastModified,
      changeFrequency: e.path === "" ? ("weekly" as const) : ("monthly" as const),
      priority: e.path === "" ? (locale === routing.defaultLocale ? 1 : 0.8) : 0.6,
      alternates: {
        languages: Object.fromEntries(routing.locales.map((l) => [l, `${BASE}/${l}${e.path}`])),
      },
    })),
  )
}
