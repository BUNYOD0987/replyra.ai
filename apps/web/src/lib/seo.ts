import { routing } from "@/i18n/routing"
import { CONTACTS, TELEGRAM_URL } from "@/lib/contacts"
import { ASSIGNABLE_PLANS, PLANS } from "@replyra/shared/plans"
import type { Metadata } from "next"

// Домен replyra.ai пока не куплен: пока метаданные (OG-картинка, canonical,
// sitemap) указывали на него, превью ссылок в Telegram/WhatsApp были битыми.
// VERCEL_PROJECT_PRODUCTION_URL даёт живой прод-домен (сейчас
// replyra-app.vercel.app; после покупки и привязки домена в Vercel станет им
// автоматически). NEXT_PUBLIC_SITE_URL — ручной override на всякий случай.
export const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ??
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : "http://localhost:3000")
export const SITE_NAME = "Replyra.AI"

const OG_LOCALES: Record<string, string> = {
  uz: "uz_UZ",
  ru: "ru_RU",
  en: "en_US",
}

/**
 * Языковые версии страницы для hreflang: по адресу на каждую локаль плюс
 * x-default — узбекская версия, язык сайта по умолчанию.
 *
 * Один источник и для <head>, и для sitemap.xml. Раньше их было три, и они
 * расходились: в <head> x-default вёл на /uz/…, в карте сайта его не было
 * вовсе, а заголовок Link от middleware next-intl указывал на адрес без
 * локали, который отвечает 307 (теперь выключен в i18n/routing.ts).
 */
export function hreflangAlternates(path: string): Record<string, string> {
  const languages: Record<string, string> = Object.fromEntries(
    routing.locales.map((l) => [l, `${SITE_URL}/${l}${path}`]),
  )
  languages["x-default"] = `${SITE_URL}/${routing.defaultLocale}${path}`
  return languages
}

export function buildPageMetadata({
  locale,
  path,
  title,
  description,
  ogType = "website",
  ogImage,
}: {
  locale: string
  path: string
  title: string | { absolute: string }
  description: string
  ogType?: "website" | "article"
  /** Абсолютный URL OG-картинки; по умолчанию — локальный /{locale}/opengraph-image */
  ogImage?: string
}): Metadata {
  const languages = hreflangAlternates(path)
  const ogTitle = typeof title === "string" ? title : title.absolute

  return {
    title,
    description,
    alternates: {
      canonical: `${SITE_URL}/${locale}${path}`,
      languages,
    },
    openGraph: {
      title: ogTitle,
      description,
      type: ogType,
      siteName: SITE_NAME,
      url: `${SITE_URL}/${locale}${path}`,
      locale: OG_LOCALES[locale],
      alternateLocale: routing.locales.filter((l) => l !== locale).map((l) => OG_LOCALES[l]),
      images: [
        {
          url: ogImage ?? `${SITE_URL}/${locale}/opengraph-image`,
          width: 1200,
          height: 630,
        },
      ],
    },
    twitter: { card: "summary_large_image" },
    robots: { index: true, follow: true },
  }
}

/**
 * Заголовок вкладки для страницы кабинета.
 *
 * Все шестнадцать страниц кабинета назывались во вкладке одинаково —
 * «Replyra.AI — Платформа ИИ-чатботов», — потому что ни одна не объявляла
 * metadata и работал `default` из корневого layout. С десятком открытых
 * вкладок отличить «Диалоги» от «Оплаты» было нельзя. Шаблон
 * `"%s · Replyra.AI"` задан там же, поэтому здесь хватает голого названия.
 *
 * Кабинет закрыт логином и запрещён в robots.txt; noindex просто повторяет
 * это в самой странице — на случай, если ссылка утечёт из адресной строки.
 */
export function buildAppPageMetadata(title: string): Metadata {
  return { title, robots: { index: false, follow: false } }
}

// Витрина цен для поисковика выводится из plans.ts — единого источника цен, а
// не переписывается руками. Ручной список пережил добавление тарифа Lite: в
// разметке минимальной платной ценой осталось 790 000, то есть ровно тот
// ценовой вход, ради закрытия которого Lite и вводили. Enterprise «по
// договорённости» — цены нет, в offers ему не место.
const PLAN_OFFERS = ASSIGNABLE_PLANS.filter((id) => id !== "enterprise").map((id) => ({
  name: PLANS[id].name.en,
  price: String(PLANS[id].priceUZS),
}))

export function orgJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${SITE_URL}/#organization`,
    name: SITE_NAME,
    url: SITE_URL,
    logo: `${SITE_URL}/icon.svg`,
    // Поля почты появляются, только если почта есть: schema.org с мёртвым
    // адресом — это то, что Google покажет в выдаче и что подтянут агрегаторы.
    ...(CONTACTS.email ? { email: CONTACTS.email } : {}),
    sameAs: [`https://t.me/${CONTACTS.telegram}`],
    contactPoint: {
      "@type": "ContactPoint",
      contactType: "customer support",
      ...(CONTACTS.email ? { email: CONTACTS.email } : { url: TELEGRAM_URL }),
    },
  }
}

export function webSiteJsonLd(locale: string) {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: SITE_NAME,
    url: SITE_URL,
    inLanguage: locale,
    publisher: { "@id": `${SITE_URL}/#organization` },
  }
}

export function softwareAppJsonLd(description: string) {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: SITE_NAME,
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    url: SITE_URL,
    description,
    inLanguage: ["uz", "ru", "en"],
    publisher: { "@id": `${SITE_URL}/#organization` },
    offers: PLAN_OFFERS.map((o) => ({
      "@type": "Offer",
      name: o.name,
      price: o.price,
      priceCurrency: "UZS",
    })),
  }
}

export function faqJsonLd(items: { q: string; a: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((i) => ({
      "@type": "Question",
      name: i.q,
      acceptedAnswer: { "@type": "Answer", text: i.a },
    })),
  }
}

export function blogPostingJsonLd({
  locale,
  slug,
  title,
  excerpt,
  date,
  inLanguage,
}: {
  locale: string
  slug: string
  title: string
  excerpt: string
  date: string
  inLanguage: string
}) {
  return {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: title,
    description: excerpt,
    datePublished: date,
    inLanguage,
    mainEntityOfPage: `${SITE_URL}/${locale}/blog/${slug}`,
    author: { "@id": `${SITE_URL}/#organization` },
    publisher: { "@id": `${SITE_URL}/#organization` },
  }
}

export function breadcrumbJsonLd(items: { name: string; url: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: it.name,
      item: it.url,
    })),
  }
}

export function contactPageJsonLd(locale: string, title: string) {
  return {
    "@context": "https://schema.org",
    "@type": "ContactPage",
    name: title,
    url: `${SITE_URL}/${locale}/contacts`,
    mainEntity: { "@id": `${SITE_URL}/#organization` },
  }
}
