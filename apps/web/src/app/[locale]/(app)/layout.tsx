import AppShell from "@/components/app/AppShell"
import { APP_CLIENT_NAMESPACES, pickMessages } from "@/i18n/client-messages"
import { getPlatformRole, getUser } from "@/lib/auth-server"
import { getSubscription, getWaitingConversations } from "@/lib/cabinet-data"
import { NextIntlClientProvider } from "next-intl"
import { getMessages, setRequestLocale } from "next-intl/server"
import { JetBrains_Mono } from "next/font/google"
import { redirect } from "next/navigation"

// App-шрифты живут здесь, а не в корневом layout: лендинг их не использует,
// а их preload-файлы отъедали полосу у LCP-текста героя (замер Lighthouse).
// Текст кабинета — Onest с <body> (корневой layout). Здесь только моно для
// цифр и времени: у него своя переменная, её читает утилита font-mono.
const mono = JetBrains_Mono({
  subsets: ["latin", "cyrillic"],
  variable: "--font-mono",
  display: "swap",
})

type Props = {
  children: React.ReactNode
  params: Promise<{ locale: string }>
}

export default async function AppLayout({ children, params }: Props) {
  const { locale } = await params
  setRequestLocale(locale)

  // Параллельно: раньше был последовательный await getUser → await getPlatformRole
  // (два round-trip'а к API подряд). getPlatformRole без cookie дешёв (вернёт null),
  // так что гонять его до проверки user безопасно.
  // Всё параллельно и во Франкфурте, рядом с API: подписка и «ждут ответа»
  // для меню приезжают вместе со страницей, а не отдельными запросами из
  // браузера. Страница панели берёт их же из кэша рендера (cabinet-data.ts).
  const [user, role, messages, subscription, waiting] = await Promise.all([
    getUser(),
    getPlatformRole(),
    getMessages(),
    getSubscription(),
    getWaitingConversations(),
  ])
  if (!user) {
    redirect(`/${locale}/login`)
  }

  return (
    <div className={`${mono.variable} contents`}>
      {/* Разделы словаря кабинета — вложенным провайдером: публичные страницы
          их не получают, а кабинет не получает тексты лендинга. */}
      <NextIntlClientProvider
        messages={pickMessages(messages, APP_CLIENT_NAMESPACES)}
        timeZone="Asia/Tashkent"
      >
        <AppShell
          userName={user.name}
          userEmail={user.email}
          role={role}
          initialWaiting={waiting ? waiting.length : null}
          initialSubscription={subscription}
        >
          {children}
        </AppShell>
      </NextIntlClientProvider>
    </div>
  )
}
