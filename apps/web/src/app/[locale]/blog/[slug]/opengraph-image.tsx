import { routing } from "@/i18n/routing"
import { getPost, getPosts } from "@/lib/blog"
import { OG, OG_HOST, ogFonts } from "@/lib/og/theme"
import { ImageResponse } from "next/og"

export const size = { width: 1200, height: 630 }
export const contentType = "image/png"
export const alt = "Replyra.AI Blog"

/**
 * Картинки всех статей рисуются при сборке, как и сами статьи.
 *
 * Без этого маршрут был динамическим: каждый запрос превью — вызов функции с
 * Satori, 0,7–2,9 с, и CDN ничего не кэшировал (x-vercel-cache: MISS каждый
 * раз). Превью-бот Telegram столько не всегда ждёт — ссылка уходила без
 * картинки. Набор — тот же, что у blog/[slug]/page.tsx.
 */
export function generateStaticParams() {
  return routing.locales.flatMap((locale) =>
    getPosts(locale).map((p) => ({ locale, slug: p.slug })),
  )
}

export default async function OgImage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>
}) {
  const { locale, slug } = await params
  // Локаль обязательна: иначе картинка для ссылки на /uz/blog/... уходила бы
  // в соцсети с русским заголовком.
  const post = getPost(slug, locale)
  // Статьи нет — и картинки нет. Раньше тут рисовалась заглушка «Replyra.AI»
  // со статусом 200: любой выдуманный адрес выглядел для ботов живым.
  // (dynamicParams = false для картинок Next не пробрасывает, поэтому 404 — здесь.)
  if (!post) return new Response("Not Found", { status: 404 })
  const fullTitle = post.meta.title
  // satori не поддерживает -webkit-line-clamp — обрезаем заранее (~3 строки по 58px)
  const title = fullTitle.length > 90 ? `${fullTitle.slice(0, 89).trimEnd()}…` : fullTitle
  const date = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(post.meta.date))

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        background: OG.bg,
        color: OG.fg,
        padding: 72,
        fontFamily: "Onest",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
        <div style={{ display: "flex", fontSize: 36, fontWeight: 800, letterSpacing: "-0.02em" }}>
          replyra<span style={{ color: OG.brand }}>.</span>ai
        </div>
        <div
          style={{
            display: "flex",
            padding: "6px 16px",
            borderRadius: 999,
            border: `1.5px solid ${OG.line}`,
            background: OG.card,
            fontSize: 20,
            fontWeight: 500,
            color: OG.muted,
          }}
        >
          Blog
        </div>
      </div>
      <div
        style={{
          fontSize: 60,
          fontWeight: 800,
          letterSpacing: "-0.03em",
          lineHeight: 1.12,
          maxWidth: 1040,
        }}
      >
        {title}
      </div>
      <div style={{ display: "flex", fontSize: 24, fontWeight: 500, color: OG.muted, gap: 14 }}>
        <span>{date}</span>
        <span>·</span>
        <span>{OG_HOST}</span>
      </div>
    </div>,
    { ...size, fonts: await ogFonts() },
  )
}
