import { getTranslations, setRequestLocale } from "next-intl/server";
import LegalArticle from "@/components/landing/LegalArticle";
import { buildPageMetadata } from "@/lib/seo";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "legal" });
  return buildPageMetadata({ locale, path: "/terms", title: t("termsTitle"), description: t("termsDescription") });
}

export default async function TermsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <LegalArticle doc="terms" locale={locale} titleKey="termsTitle" />;
}
