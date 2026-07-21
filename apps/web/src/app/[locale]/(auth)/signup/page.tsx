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
    path: "/signup",
    title: t("signupTitle"),
    description: t("signupSubtitle"),
  })
}

export default async function SignupPage({ params }: Props) {
  const { locale } = await params
  if (!hasLocale(routing.locales, locale)) notFound()
  setRequestLocale(locale)
  return <NightAuth locale={locale} mode="signup" fontClass={nightFontClass} />
}
