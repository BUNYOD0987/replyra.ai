/**
 * Страница «не найдено» для всего сайта.
 *
 * До неё здесь работала заглушка Next.js: чёрный текст «404: This page could
 * not be found» на белом фоне, по-английски, без бренда и без единой ссылки
 * назад. Человек, пришедший по устаревшей ссылке — из поиска, из переписки, из
 * старой закладки, — упирался в тупик и уходил с сайта. Это происходило и на
 * /uz, и на /ru: локаль в адресе на заглушку не влияла.
 *
 * Локаль берём из адреса, потому что этот файл рендерится ВНЕ [locale] —
 * провайдера переводов здесь нет, и подписи заданы явно на трёх языках.
 * Тот же приём, что в global-error.tsx.
 */
import { headers } from "next/headers"

const TEXT = {
  uz: {
    title: "Sahifa topilmadi",
    body: "Havola eskirgan yoki manzilda xatolik bor. Bosh sahifadan boshlang — agent joyida.",
    home: "Bosh sahifaga",
    pricing: "Narxlar",
  },
  ru: {
    title: "Страница не найдена",
    body: "Ссылка устарела или в адресе опечатка. Начните с главной — агент на месте.",
    home: "На главную",
    pricing: "Цены",
  },
  en: {
    title: "Page not found",
    body: "The link is out of date or the address has a typo. Start from the home page — the agent is on shift.",
    home: "Back to home",
    pricing: "Pricing",
  },
} as const

export default async function NotFound() {
  const list = await headers()
  // x-replyra-path ставит наш proxy (src/proxy.ts): встроенных заголовков с
  // исходным адресом Next для этой страницы не отдаёт.
  const path = list.get("x-replyra-path") ?? ""
  const referer = list.get("referer") ?? ""
  const match = `${path} ${referer}`.match(/\/(uz|ru|en)(?:\/|$)/)
  const locale = (match?.[1] ?? "uz") as keyof typeof TEXT
  const t = TEXT[locale]

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        background: "#0f1320",
        color: "#f5efe0",
        fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
        padding: "24px",
        textAlign: "center",
      }}
    >
      <div style={{ maxWidth: 460 }}>
        <div style={{ fontSize: "0.8rem", letterSpacing: "0.18em", opacity: 0.5 }}>
          REPLYRA<span style={{ color: "#d8a13a" }}>.</span>AI
        </div>
        <div style={{ fontSize: "4.5rem", fontWeight: 800, lineHeight: 1, marginTop: 18 }}>404</div>
        <h1 style={{ fontSize: "1.5rem", fontWeight: 700, margin: "14px 0 10px" }}>{t.title}</h1>
        <p style={{ margin: 0, opacity: 0.72, lineHeight: 1.6 }}>{t.body}</p>
        <div
          style={{
            marginTop: 26,
            display: "flex",
            gap: 12,
            justifyContent: "center",
            flexWrap: "wrap",
          }}
        >
          <a
            href={`/${locale}`}
            style={{
              background: "#d8a13a",
              color: "#1a1408",
              padding: "11px 20px",
              borderRadius: 12,
              fontWeight: 700,
              textDecoration: "none",
            }}
          >
            {t.home}
          </a>
          <a
            href={`/${locale}#pricing`}
            style={{
              border: "1px solid rgba(245,239,224,0.28)",
              color: "#f5efe0",
              padding: "11px 20px",
              borderRadius: 12,
              textDecoration: "none",
            }}
          >
            {t.pricing}
          </a>
        </div>
      </div>
    </div>
  )
}
