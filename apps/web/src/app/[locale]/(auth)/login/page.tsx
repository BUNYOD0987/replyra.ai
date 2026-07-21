import "@/components/auth/night/auth-night.css"
import NightAuth from "@/components/auth/night/NightAuth"
import { nightFontClass } from "@/components/landing/night/fonts"
import { routing } from "@/i18n/routing"
import { buildPageMetadata } from "@/lib/seo"
import { hasLocale } from "next-intl"
import { getTranslations, setRequestLocale } from "next-intl/server"
import { notFound } from "next/navigation"

type Props = { params: Promise<{ locale: string }> }

export async function generateMetadata({ params }: Props) {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: "auth" })
  return buildPageMetadata({
    locale,
    path: "/login",
    title: t("loginTitle"),
    description: t("loginSubtitle"),
  })
}

export default async function LoginPage({ params }: Props) {
  const { locale } = await params
  if (!hasLocale(routing.locales, locale)) notFound()
  setRequestLocale(locale)
  return <NightAuth locale={locale} mode="login" fontClass={nightFontClass} />
}
