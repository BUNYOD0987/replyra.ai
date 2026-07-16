import type { MetadataRoute } from "next";
import { routing } from "@/i18n/routing";
import { getPosts } from "@/lib/blog";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = "https://linza.uz";
  const now = new Date();
  const staticPaths = ["", "/about", "/contacts", "/blog", "/privacy", "/terms"];
  const blogPaths = getPosts().map((p) => `/blog/${p.slug}`);

  return routing.locales.flatMap((locale) =>
    [...staticPaths, ...blogPaths].map((p) => ({
      url: `${base}/${locale}${p}`,
      lastModified: now,
      changeFrequency: p === "" ? ("weekly" as const) : ("monthly" as const),
      priority: p === "" ? (locale === routing.defaultLocale ? 1 : 0.8) : 0.6,
    })),
  );
}
