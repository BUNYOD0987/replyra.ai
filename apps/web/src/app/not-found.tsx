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
 * Тот же приём, что в global-error.tsx. Стили — свои, в духе «Мессенджера»:
 * globals.css сюда не гарантирован, поэтому цвета заданы здесь же, а тёмная
 * тема берётся из системы. Внутри кабинета 404 рисует своя страница с меню —
 * (app)/app/not-found.tsx.
 */
import type { Metadata } from "next"
import { headers } from "next/headers"

// Без заголовка вкладка показывала пустое имя — непонятно, что за сайт открыт.
export const metadata: Metadata = { title: "404 · Replyra.AI" }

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

const CSS = `
body{margin:0}
.nf{--bg:#f5f6f3;--fg:#121613;--muted:#5d655f;--line:#e1e5df;--card:#fff;--brand:#c9962e;
min-height:100vh;display:grid;place-items:center;padding:24px;box-sizing:border-box;
background:var(--bg);color:var(--fg);text-align:center;
font-family:Onest,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}
@media (prefers-color-scheme:dark){.nf{--bg:#0e110f;--fg:#eef1ec;--muted:#a1aaa3;--line:rgba(238,241,236,.14);--card:#161a17;--brand:#e8b14c}}
.nf-logo{font-size:17px;font-weight:800;letter-spacing:-.02em}
.nf-code{font-family:ui-monospace,"JetBrains Mono",monospace;font-size:13px;color:var(--muted);margin-top:28px}
.nf h1{font-size:28px;line-height:1.15;font-weight:800;letter-spacing:-.025em;margin:10px 0 10px;text-wrap:balance}
.nf p{margin:0 auto;max-width:360px;color:var(--muted);font-size:15px;line-height:1.55}
.nf-row{margin-top:28px;display:flex;gap:10px;justify-content:center;flex-wrap:wrap}
.nf a.b{display:inline-flex;align-items:center;height:48px;padding:0 24px;border-radius:999px;
font-weight:700;font-size:15px;text-decoration:none;transition:opacity .15s}
.nf a.b:hover{opacity:.85}
.nf a.b:focus-visible{outline:2px solid var(--fg);outline-offset:3px}
.nf .p{background:var(--fg);color:var(--bg)}
.nf .s{background:var(--card);color:var(--fg);border:1px solid var(--line)}
`

export default async function NotFound() {
  const list = await headers()
  // x-replyra-path ставит наш proxy (src/proxy.ts): встроенных заголовков с
  // исходным адресом Next для этой страницы не отдаёт.
  const path = list.get("x-replyra-path") ?? ""
  const referer = list.get("referer") ?? ""
  // Путь приходит со строкой запроса (`/ru?utm=…`), поэтому граница локали —
  // не только «/», но и «?» и «#».
  const match = `${path} ${referer}`.match(/\/(uz|ru|en)(?:[/?#\s]|$)/)
  const locale = (match?.[1] ?? "uz") as keyof typeof TEXT
  const t = TEXT[locale]

  return (
    <div className="nf">
      <style>{CSS}</style>
      <div>
        <div className="nf-logo">
          replyra<span style={{ color: "var(--brand)" }}>.</span>ai
        </div>
        <div className="nf-code">404</div>
        <h1>{t.title}</h1>
        <p>{t.body}</p>
        <div className="nf-row">
          <a className="b p" href={`/${locale}`}>
            {t.home}
          </a>
          <a className="b s" href={`/${locale}#pricing`}>
            {t.pricing}
          </a>
        </div>
      </div>
    </div>
  )
}
