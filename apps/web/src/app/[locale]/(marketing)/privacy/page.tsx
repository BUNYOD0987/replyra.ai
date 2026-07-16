import { getTranslations, setRequestLocale } from "next-intl/server";
import LegalArticle from "@/components/landing/LegalArticle";
import { buildPageMetadata } from "@/lib/seo";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "legal" });
  return buildPageMetadata({ locale, path: "/privacy", title: t("privacyTitle"), description: t("privacyDescription") });
}

export default async function PrivacyPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <LegalArticle doc="privacy" locale={locale} titleKey="privacyTitle" />;
}
