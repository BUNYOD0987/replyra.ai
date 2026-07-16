import type { MetadataRoute } from "next";
import { routing } from "@/i18n/routing";
import { getPosts } from "@/lib/blog";

const BASE = "https://replyra.ai";

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  const entries: { path: string; lastModified: Date }[] = [
    ...["", "/about", "/contacts", "/blog", "/privacy", "/terms"].map((p) => ({
      path: p,
      lastModified: now,
    })),
    ...getPosts().map((p) => ({
      path: `/blog/${p.slug}`,
      lastModified: new Date(p.date),
    })),
  ];

  return routing.locales.flatMap((locale) =>
    entries.map((e) => ({
      url: `${BASE}/${locale}${e.path}`,
      lastModified: e.lastModified,
      changeFrequency: e.path === "" ? ("weekly" as const) : ("monthly" as const),
      priority:
        e.path === "" ? (locale === routing.defaultLocale ? 1 : 0.8) : 0.6,
      alternates: {
        languages: Object.fromEntries(
          routing.locales.map((l) => [l, `${BASE}/${l}${e.path}`]),
        ),
      },
    })),
  );
}
