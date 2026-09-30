import { routing } from "@/i18n/routing"
import { OG, OG_HOST, ogFonts } from "@/lib/og/theme"
import { getTranslations } from "next-intl/server"
import { ImageResponse } from "next/og"

export const size = { width: 1200, height: 630 }
export const contentType = "image/png"
export const alt = "Replyra.AI"

// Три картинки — по одной на язык — рисуются при сборке. Без этого каждый
// запрос превью шёл в функцию с Satori (до 2,9 с) мимо кэша CDN.
export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }))
}

// Та же переписка, что в герое лендинга: превью обещает ровно то, что человек
// увидит, открыв ссылку.
const Q = "Salom! Yakshanba kuni ishlaysizmi?"
const A = "Dushanbadan shanbagacha 9:00–18:00. Yakshanba — dam olish kuni."

export default async function OgImage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: "meta" })
  const h = await getTranslations({ locale, namespace: "home" })

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        background: OG.bg,
        color: OG.fg,
        padding: 64,
        gap: 56,
        fontFamily: "Onest",
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          flex: 1,
        }}
      >
        <div style={{ display: "flex", fontSize: 36, fontWeight: 800, letterSpacing: "-0.02em" }}>
          replyra<span style={{ color: OG.brand }}>.</span>ai
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
          <div
            style={{
              fontSize: 62,
              fontWeight: 800,
              letterSpacing: "-0.035em",
              lineHeight: 1.06,
            }}
          >
            {h("hero.title")}
          </div>
          <div style={{ fontSize: 25, fontWeight: 500, color: OG.muted, lineHeight: 1.35 }}>
            {t("ogTagline")}
          </div>
        </div>
        <div style={{ display: "flex", fontSize: 22, fontWeight: 500, color: OG.muted }}>
          {OG_HOST}
        </div>
      </div>

      <div
        style={{
          width: 470,
          display: "flex",
          flexDirection: "column",
          alignSelf: "center",
          background: OG.card,
          border: `1.5px solid ${OG.line}`,
          borderRadius: 30,
          overflow: "hidden",
          boxShadow: "0 30px 60px -36px rgba(18,22,19,0.35)",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 14,
            padding: "20px 24px",
            borderBottom: `1.5px solid ${OG.line}`,
          }}
        >
          <div
            style={{
              width: 48,
              height: 48,
              borderRadius: 999,
              background: OG.brand,
              color: OG.brandFg,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 22,
              fontWeight: 800,
            }}
          >
            B
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <div style={{ fontSize: 21, fontWeight: 800 }}>Barakat Market</div>
            <div style={{ fontSize: 17, fontWeight: 500, color: OG.link }}>{h("chat.status")}</div>
          </div>
        </div>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 16,
            padding: "26px 22px 30px",
            background: OG.bg,
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
            <div
              style={{
                maxWidth: 340,
                padding: "14px 18px",
                borderRadius: "20px 20px 6px 20px",
                background: OG.onlineSoft,
                fontSize: 21,
                fontWeight: 500,
                lineHeight: 1.3,
              }}
            >
              {Q}
            </div>
          </div>
          <div
            style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 6 }}
          >
            <div
              style={{
                maxWidth: 370,
                padding: "14px 18px",
                borderRadius: "20px 20px 20px 6px",
                background: OG.card,
                border: `1.5px solid ${OG.line}`,
                fontSize: 21,
                fontWeight: 500,
                lineHeight: 1.3,
              }}
            >
              {A}
            </div>
            <div style={{ fontSize: 15, fontWeight: 500, color: OG.muted, paddingLeft: 4 }}>
              {`21:47 · ${h("chat.metaUz")}`}
            </div>
          </div>
        </div>
      </div>
    </div>,
    { ...size, fonts: await ogFonts() },
  )
}
