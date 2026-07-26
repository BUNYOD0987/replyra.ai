import { readFile } from "node:fs/promises"
import path from "node:path"
import { getPost } from "@/lib/blog"
import { ImageResponse } from "next/og"

export const size = { width: 1200, height: 630 }
export const contentType = "image/png"
export const alt = "Replyra.AI Blog"

export default async function OgImage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>
}) {
  const { locale, slug } = await params
  // Локаль обязательна: иначе картинка для ссылки на /uz/blog/... уходила бы
  // в соцсети с русским заголовком.
  const post = getPost(slug, locale)
  const manrope = await readFile(path.join(process.cwd(), "src/lib/og/Manrope-ExtraBold.ttf"))
  const fullTitle = post?.meta.title ?? "Replyra.AI"
  // satori не поддерживает -webkit-line-clamp — обрезаем заранее (~3 строки по 58px)
  const title = fullTitle.length > 90 ? `${fullTitle.slice(0, 89).trimEnd()}…` : fullTitle
  const date = post
    ? new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric" }).format(
        new Date(post.meta.date),
      )
    : ""

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        background: "#FDFCFA",
        color: "#181512",
        padding: 80,
        fontFamily: "Manrope",
      }}
    >
      <div
        style={{ display: "flex", alignItems: "center", gap: 18, fontSize: 40, fontWeight: 800 }}
      >
        <div style={{ width: 20, height: 20, borderRadius: 999, background: "#FF9E5E" }} />
        Replyra.AI
      </div>
      <div
        style={{
          fontSize: 58,
          fontWeight: 800,
          letterSpacing: "-0.025em",
          lineHeight: 1.15,
          maxWidth: 1020,
        }}
      >
        {title}
      </div>
      <div style={{ fontSize: 26, color: "#6E675E" }}>{`Blog · ${date}`}</div>
    </div>,
    {
      ...size,
      fonts: [{ name: "Manrope", data: manrope, weight: 800, style: "normal" }],
    },
  )
}
