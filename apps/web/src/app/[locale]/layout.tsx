import ServiceWorker from "@/components/ServiceWorker"
import ThemeProvider from "@/components/layout/ThemeProvider"
import { PUBLIC_CLIENT_NAMESPACES, pickMessages } from "@/i18n/client-messages"
import { routing } from "@/i18n/routing"
import { SITE_URL } from "@/lib/seo"
import type { Metadata, Viewport } from "next"
import { NextIntlClientProvider, hasLocale } from "next-intl"
import { getMessages, getTranslations, setRequestLocale } from "next-intl/server"
import { Onest } from "next/font/google"
import { headers } from "next/headers"
import { notFound } from "next/navigation"
import "../globals.css"

// Единственный шрифт сайта и кабинета: каждый preload-файл конкурирует с
// LCP-текстом героя на Slow 4G. body берёт Onest через --font-body (см.
// globals.css). Моно для цифр и времени подключается только там, где оно
// есть: в кабинете ((app)/layout.tsx), на главной и на странице входа.
const landing = Onest({
  // cyrillic: без него русский/узб-кириллица падали в system-ui.
  subsets: ["latin", "cyrillic"],
  variable: "--font-landing",
  // optional: swap перезаписывает LCP героя моментом прихода woff2 (~3s на
  // Slow 4G). С optional LCP = первый пейнт fallback-шрифта (метрически
  // подогнан next/font'ом, CLS 0); Onest включается из кэша со второго
  // просмотра. Замеры: docs/plans §Д7#1, порог LCP < 2.5s.
  display: "optional",
})

type Props = {
  children: React.ReactNode
  params: Promise<{ locale: string }>
}

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }))
}

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f6f3" },
    { media: "(prefers-color-scheme: dark)", color: "#0e110f" },
  ],
}

export async function generateMetadata({ params }: Omit<Props, "children">): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: "meta" })
  return {
    metadataBase: new URL(SITE_URL),
    title: { default: t("title"), template: "%s · Replyra.AI" },
    description: t("description"),
    // Манифест на языке страницы: с /uz устанавливается узбекское приложение
    // (см. lib/web-manifest.ts).
    manifest: `/${locale}/manifest.webmanifest`,
    // iOS ignores the web manifest entirely: "Add to Home Screen" reads these
    // instead. Without them an installed app on iPhone gets a screenshot of
    // the page as its icon and opens inside Safari's chrome.
    appleWebApp: {
      capable: true,
      title: "Replyra",
      // Не black-translucent: при нём iOS кладёт страницу ПОД строку
      // состояния, и часы с батареей ложились поверх логотипа и шапки —
      // отступа env(safe-area-inset-top) на сайте нет. default отдаёт строке
      // состояния своё место над страницей.
      statusBarStyle: "default",
    },
    icons: {
      icon: [
        { url: "/icon.svg", type: "image/svg+xml" },
        { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      ],
      apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }],
    },
  }
}

export default async function LocaleLayout({ children, params }: Props) {
  const { locale } = await params
  if (!hasLocale(routing.locales, locale)) {
    notFound()
  }

  setRequestLocale(locale)
  const messages = await getMessages()
  // Nonce кладёт proxy.ts на каждый запрос. Без него скрипт темы не выполнится
  // под CSP, и тёмная тема снова начнёт мигать белым кадром.
  const nonce = (await headers()).get("x-nonce") ?? undefined

  return (
    // data-scroll-behavior: у <html> стоит scroll-behavior: smooth. Без этого
    // атрибута Next не знает, что плавность намеренная, и при переходе между
    // страницами прокрутка наверх анимируется — вместо мгновенной подаётся
    // «уезжающая» страница. Атрибут отключает плавность только на время
    // навигации, внутристраничные якоря остаются плавными.
    <html lang={locale} suppressHydrationWarning data-scroll-behavior="smooth">
      <body className={landing.variable}>
        {/* Тема применяется ДО первой отрисовки, иначе тёмная тема мигает
            белым кадром. Скрипт живёт здесь, а не в ThemeProvider: на
            <script> внутри клиентского дерева React 19 сыплет в консоль
            «Encountered a script tag while rendering React component».
            Логика и ключ replyra-theme зеркалят ThemeProvider. */}
        <script
          nonce={nonce}
          // Браузер СТИРАЕТ атрибут nonce сразу после применения CSP — иначе
          // его можно было бы вычитать селектором CSS и подсунуть свой скрипт.
          // При гидратации React видит на сервере nonce="…", а в DOM уже
          // nonce="" и ругается на расхождение. Расхождение здесь ожидаемое и
          // безвредное: скрипт к этому моменту давно отработал.
          suppressHydrationWarning
          // biome-ignore lint/security/noDangerouslySetInnerHtml: статичная строка без пользовательского ввода
          dangerouslySetInnerHTML={{
            __html:
              'try{var t=localStorage.getItem("replyra-theme");var d=t==="dark"||(t!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches);var r=document.documentElement;r.classList.remove("light","dark");r.classList.add(d?"dark":"light");r.style.colorScheme=d?"dark":"light"}catch(e){}',
          }}
        />
        <ServiceWorker />
        <ThemeProvider>
          {/* timeZone и здесь тоже: серверная часть берёт её из i18n/request.ts,
              а клиентские useFormatter — из провайдера. Разъедутся — получим
              hydration mismatch и UTC-время в диалогах. */}
          <NextIntlClientProvider
            locale={locale}
            // Только то, что читают клиентские компоненты публичных страниц;
            // кабинет подкладывает свои разделы во вложенном провайдере.
            messages={pickMessages(messages, PUBLIC_CLIENT_NAMESPACES)}
            timeZone="Asia/Tashkent"
          >
            {children}
          </NextIntlClientProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}
