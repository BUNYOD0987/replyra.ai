import MessengerLanding from "@/components/landing/messenger/MessengerLanding"
import JsonLd from "@/components/seo/JsonLd"
import { routing } from "@/i18n/routing"
import {
  buildPageMetadata,
  faqJsonLd,
  orgJsonLd,
  softwareAppJsonLd,
  webSiteJsonLd,
} from "@/lib/seo"
import type { Viewport } from "next"
import { hasLocale } from "next-intl"
import { getTranslations, setRequestLocale } from "next-intl/server"
import { JetBrains_Mono } from "next/font/google"
import { notFound } from "next/navigation"

/* Моно — только для цифр и времени (цены, «21:47», шаги). Текст страницы —
 * Onest с <body>. optional и без preload: этот файл не должен спорить с
 * заголовком первого экрана за сеть — порог LCP < 2.5 с на Slow 4G. */
const mono = JetBrains_Mono({
  subsets: ["latin", "cyrillic"],
  variable: "--font-mono",
  display: "optional",
  preload: false,
})

type Props = { params: Promise<{ locale: string }> }

// Главная всегда тёмная (Greenflare): панель браузера того же цвета при любой
// теме устройства, иначе на светлом телефоне сверху была бы светлая полоса.
export const viewport: Viewport = { themeColor: "#0e110f" }

export async function generateMetadata({ params }: Props) {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: "meta" })
  return buildPageMetadata({
    locale,
    path: "",
    title: { absolute: t("title") },
    description: t("description"),
  })
}

export default async function HomePage({ params }: Props) {
  const { locale } = await params
  if (!hasLocale(routing.locales, locale)) notFound()

  setRequestLocale(locale)

  const tMeta = await getTranslations({ locale, namespace: "meta" })
  const tFaq = await getTranslations({ locale, namespace: "faq" })
  const faqItems = Array.from({ length: 6 }, (_, i) => ({
    q: tFaq(`items.${i + 1}.q`),
    a: tFaq(`items.${i + 1}.a`),
  }))

  return (
    <>
      <JsonLd
        data={[
          orgJsonLd(),
          webSiteJsonLd(locale),
          softwareAppJsonLd(tMeta("description")),
          faqJsonLd(faqItems),
        ]}
      />
      <div className={mono.variable}>
        <MessengerLanding />
      </div>
    </>
  )
}
