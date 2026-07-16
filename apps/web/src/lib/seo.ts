import type { Metadata } from "next";
import { routing } from "@/i18n/routing";
import { CONTACTS } from "@/lib/contacts";

export const SITE_URL = "https://replyra.ai";
export const SITE_NAME = "Replyra.AI";

const OG_LOCALES: Record<string, string> = {
  uz: "uz_UZ",
  ru: "ru_RU",
  en: "en_US",
};

export function buildPageMetadata({
  locale,
  path,
  title,
  description,
  ogType = "website",
  ogImage,
}: {
  locale: string;
  path: string;
  title: string | { absolute: string };
  description: string;
  ogType?: "website" | "article";
  /** Абсолютный URL OG-картинки; по умолчанию — локальный /{locale}/opengraph-image */
  ogImage?: string;
}): Metadata {
  const languages: Record<string, string> = Object.fromEntries(
    routing.locales.map((l) => [l, `${SITE_URL}/${l}${path}`]),
  );
  languages["x-default"] = `${SITE_URL}/${routing.defaultLocale}${path}`;
  const ogTitle = typeof title === "string" ? title : title.absolute;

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
      alternateLocale: routing.locales
        .filter((l) => l !== locale)
        .map((l) => OG_LOCALES[l]),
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
  };
}

// Цены синхронизированы с messages pricing.plans.*.price — менять в обоих местах.
const PLAN_OFFERS = [
  { name: "Start", price: "0" },
  { name: "Pro", price: "790000" },
  { name: "Business", price: "2490000" },
] as const;

export function orgJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${SITE_URL}/#organization`,
    name: SITE_NAME,
    url: SITE_URL,
    logo: `${SITE_URL}/icon.svg`,
    email: CONTACTS.email,
    sameAs: [`https://t.me/${CONTACTS.telegram}`],
    contactPoint: {
      "@type": "ContactPoint",
      contactType: "customer support",
      email: CONTACTS.email,
    },
  };
}

export function webSiteJsonLd(locale: string) {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: SITE_NAME,
    url: SITE_URL,
    inLanguage: locale,
    publisher: { "@id": `${SITE_URL}/#organization` },
  };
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
  };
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
  };
}

export function blogPostingJsonLd({
  locale,
  slug,
  title,
  excerpt,
  date,
  inLanguage,
}: {
  locale: string;
  slug: string;
  title: string;
  excerpt: string;
  date: string;
  inLanguage: string;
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
  };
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
  };
}

export function contactPageJsonLd(locale: string, title: string) {
  return {
    "@context": "https://schema.org",
    "@type": "ContactPage",
    name: title,
    url: `${SITE_URL}/${locale}/contacts`,
    mainEntity: { "@id": `${SITE_URL}/#organization` },
  };
}
