/**
 * Страница «не найдено» для всего сайта.
 *
 * До неё здесь работала заглушка Next.js: чёрный текст «404: This page could
 * not be found» на белом фоне, по-английски, без бренда и без единой ссылки
 * назад. Человек, пришедший по устаревшей ссылке — из поиска, из переписки, из
 * старой закладки, — упирался в тупик и уходил с сайта. Это происходило и на
 * /uz, и на /ru: локаль в адресе на заглушку не влияла.
 *
 * Сюда приходит любой адрес, которому нет маршрута: /ru/opechatka,
 * /uz/blog/eski-maqola, /wp-login.php. Файл лежит ВЫШЕ [locale]/layout.tsx,
 * поэтому документ целиком — `<html lang>`, шрифт — рисует сам (корневой
 * app/layout.tsx только пропускает дальше). Раньше `<html>` был чужой, от
 * Next, без lang: читалка выбирала голос наугад, а заголовок шёл системным
 * шрифтом вместо Onest.
 *
 * Локаль берём из адреса: params здесь нет. Тексты — те же ключи, что у 404
 * внутри локали ((marketing)/not-found.tsx). Стили — свои, в духе
 * «Мессенджера»: globals.css сюда не подключён, поэтому цвета заданы здесь
 * же, а тёмная тема берётся из системы. Внутри кабинета 404 рисует своя
 * страница с меню — (app)/app/not-found.tsx.
 */
import { routing } from "@/i18n/routing"
import type { Metadata } from "next"
import { getTranslations } from "next-intl/server"
import { Onest } from "next/font/google"
import { headers } from "next/headers"

// Тот же шрифт, что в [locale]/layout.tsx. swap, а не optional: гнаться за
// LCP на 404 незачем, а заголовок системным шрифтом выглядел чужим.
const landing = Onest({
  subsets: ["latin", "cyrillic"],
  variable: "--font-landing",
  display: "swap",
})

// Без заголовка вкладка показывала пустое имя — непонятно, что за сайт открыт.
// absolute: шаблон «%s · Replyra.AI» из [locale]/layout.tsx не должен
// дописывать суффикс второй раз — было «404 · Replyra.AI · Replyra.AI».
export const metadata: Metadata = { title: { absolute: "404 · Replyra.AI" } }

const CSS = `
body{margin:0}
.nf{--bg:#f5f6f3;--fg:#121613;--muted:#5d655f;--line:#e1e5df;--card:#fff;--brand:#c9962e;
min-height:100vh;display:grid;place-items:center;padding:24px;box-sizing:border-box;
background:var(--bg);color:var(--fg);text-align:center;
font-family:var(--font-landing),-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}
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
  // исходным адресом Next для этой страницы не отдаёт. Мимо proxy идут только
  // пути с точкой — для них остаётся referer и язык по умолчанию.
  const path = list.get("x-replyra-path") ?? ""
  const referer = list.get("referer") ?? ""
  // Путь приходит со строкой запроса (`/ru?utm=…`), поэтому граница локали —
  // не только «/», но и «?» и «#».
  const match = `${path} ${referer}`.match(/\/(uz|ru|en)(?:[/?#\s]|$)/)
  const locale = match?.[1] ?? routing.defaultLocale
  const t = await getTranslations({ locale, namespace: "errorPage" })

  return (
    <html lang={locale}>
      <body className={landing.variable}>
        <div className="nf">
          <style>{CSS}</style>
          <div>
            <div className="nf-logo">
              replyra<span style={{ color: "var(--brand)" }}>.</span>ai
            </div>
            <div className="nf-code">404</div>
            <h1>{t("siteNotFoundTitle")}</h1>
            <p>{t("siteNotFoundDesc")}</p>
            <div className="nf-row">
              <a className="b p" href={`/${locale}`}>
                {t("siteNotFoundHome")}
              </a>
              <a className="b s" href={`/${locale}#pricing`}>
                {t("siteNotFoundPricing")}
              </a>
            </div>
          </div>
        </div>
      </body>
    </html>
  )
}
