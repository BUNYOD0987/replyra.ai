import type { Metadata } from "next";
import { routing } from "@/i18n/routing";

export const SITE_URL = "https://linza.uz";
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
}: {
  locale: string;
  path: string;
  title: string | { absolute: string };
  description: string;
  ogType?: "website" | "article";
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
    },
    twitter: { card: "summary_large_image" },
    robots: { index: true, follow: true },
  };
}
