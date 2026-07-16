import { getTranslations, setRequestLocale } from "next-intl/server";
import LegalArticle from "@/components/landing/LegalArticle";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "legal" });
  return { title: t("termsTitle") };
}

export default async function TermsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <LegalArticle doc="terms" locale={locale} titleKey="termsTitle" />;
}
