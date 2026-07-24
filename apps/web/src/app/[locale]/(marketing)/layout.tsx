import LandingFooter from "@/components/landing/LandingFooter"
import { Link, routing } from "@/i18n/routing"
import { ArrowLeft } from "lucide-react"
import { getTranslations, setRequestLocale } from "next-intl/server"

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }))
}

export default async function MarketingLayout({
  children,
  params,
}: {
  children: React.ReactNode
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations("common")
  return (
    <div className="landing">
      {/* Вторичные страницы (Политика/Оферта/О-нас/Контакты/блог) не нуждаются в
          полном меню лендинга — только возврат на главную. */}
      <main className="mx-auto w-full max-w-[1240px] px-5 pt-10 pb-24 md:px-10 md:pt-14">
        <Link
          href="/"
          className="mb-10 inline-flex items-center gap-2 rounded-full border border-[var(--lp-line)] bg-[var(--lp-card)] px-4 py-2 text-sm font-medium text-[var(--lp-muted)] transition-colors hover:text-[var(--lp-ink)]"
        >
          <ArrowLeft className="h-4 w-4" />
          {t("backHome")}
        </Link>
        {children}
      </main>
      <LandingFooter />
    </div>
  )
}
