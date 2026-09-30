import LandingHeader from "@/components/landing/messenger/LandingHeader"
import SiteFooter from "@/components/landing/messenger/SiteFooter"
import { routing } from "@/i18n/routing"
import { signupsOpen } from "@/lib/signups"
import { setRequestLocale } from "next-intl/server"

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }))
}

/**
 * Вторичные страницы (О нас, Контакты, блог, документы) — в той же шапке и
 * подвале, что и главная. Раньше здесь была лишь кнопка «На главную» и подвал
 * в другой палитре: с «Оферты» нельзя было ни войти, ни дойти до тарифов.
 */
export default async function MarketingLayout({
  children,
  params,
}: {
  children: React.ReactNode
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  setRequestLocale(locale)
  return (
    <div className="min-h-screen bg-background text-foreground">
      <LandingHeader signupsOpen={await signupsOpen()} />
      <main className="mx-auto w-full max-w-[1240px] px-5 pt-12 pb-24 md:px-10 md:pt-16">
        {children}
      </main>
      <SiteFooter />
    </div>
  )
}
