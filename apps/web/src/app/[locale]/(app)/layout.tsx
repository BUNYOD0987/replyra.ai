import AppShell from "@/components/app/AppShell"
import { getPlatformRole, getUser } from "@/lib/auth-server"
import { setRequestLocale } from "next-intl/server"
import { Inter, JetBrains_Mono, Space_Grotesk } from "next/font/google"
import { redirect } from "next/navigation"

// App-шрифты живут здесь, а не в корневом layout: лендинг их не использует,
// а их preload-файлы отъедали полосу у LCP-текста героя (замер Lighthouse).
const body = Inter({
  subsets: ["latin", "cyrillic"],
  variable: "--font-body",
  display: "swap",
})

const display = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
})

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
  const [user, role] = await Promise.all([getUser(), getPlatformRole()])
  if (!user) {
    redirect(`/${locale}/login`)
  }

  return (
    <div className={`${body.variable} ${display.variable} ${mono.variable} contents`}>
      <AppShell userName={user.name} userEmail={user.email} role={role}>
        {children}
      </AppShell>
    </div>
  )
}
