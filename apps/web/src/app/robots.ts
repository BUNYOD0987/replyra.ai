import { routing } from "@/i18n/routing"
import { SITE_URL } from "@/lib/seo"
import type { MetadataRoute } from "next"

const APP_PATHS = routing.locales.map((l) => `/${l}/app/`)

// AI-краулеры разрешены сознательно: цель — цитируемость в AI-ответах (GEO).
const AI_CRAWLERS = [
  "GPTBot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "ClaudeBot",
  "Claude-Web",
  "anthropic-ai",
  "PerplexityBot",
  "Google-Extended",
  "CCBot",
  "meta-externalagent",
  "Bytespider",
]

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: [...APP_PATHS, "/api/"] },
      ...AI_CRAWLERS.map((userAgent) => ({
        userAgent,
        allow: "/",
        disallow: APP_PATHS,
      })),
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  }
}
