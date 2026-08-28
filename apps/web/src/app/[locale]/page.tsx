import "@/components/landing/night/night.css"
import NightLanding from "@/components/landing/night/NightLanding"
import JsonLd from "@/components/seo/JsonLd"
import { routing } from "@/i18n/routing"
import {
  buildPageMetadata,
  faqJsonLd,
  orgJsonLd,
  softwareAppJsonLd,
  webSiteJsonLd,
} from "@/lib/seo"
import { hasLocale } from "next-intl"
import { getTranslations, setRequestLocale } from "next-intl/server"
import { Golos_Text, Unbounded } from "next/font/google"
import { notFound } from "next/navigation"

/* Шрифты концепта «Одна ночь»: заголовки — Unbounded, текст — Golos Text.
 * next/font сам хостит сабсеты (латиница + кириллица) — без внешних запросов,
 * как в исходном самодостаточном концепте. */
const displayFont = Unbounded({
  subsets: ["latin", "cyrillic"],
  weight: ["500", "800"],
  variable: "--font-display-night",
  display: "swap",
})
const bodyFont = Golos_Text({
  subsets: ["latin", "cyrillic"],
  weight: ["400", "600"],
  variable: "--font-body-night",
  display: "swap",
})

type Props = { params: Promise<{ locale: string }> }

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
      {/* Главное изображение героя подключено фоном в CSS (.hero-img), а фоны
          браузер не видит предсканером: URL находится только после загрузки и
          разбора таблицы стилей, и на медленной сети верх экрана всё это время
          остаётся пустым. Предзагрузка ставит картинку в очередь сразу с HTML —
          это самый дешёвый способ сократить LCP, не трогая сам концепт. */}
      <link
        rel="preload"
        as="image"
        href="/landing/night/hero-m.webp"
        type="image/webp"
        media="(max-width: 900px)"
        fetchPriority="high"
      />
      <link
        rel="preload"
        as="image"
        href="/landing/night/hero.webp"
        type="image/webp"
        media="(min-width: 901px)"
        fetchPriority="high"
      />
      <JsonLd
        data={[
          orgJsonLd(),
          webSiteJsonLd(locale),
          softwareAppJsonLd(tMeta("description")),
          faqJsonLd(faqItems),
        ]}
      />
      <NightLanding locale={locale} fontClass={`${displayFont.variable} ${bodyFont.variable}`} />
    </>
  )
}
