import { getTranslations, setRequestLocale } from "next-intl/server";
import LegalArticle from "@/components/landing/LegalArticle";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "legal" });
  return { title: t("privacyTitle") };
}

export default async function PrivacyPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <LegalArticle doc="privacy" locale={locale} titleKey="privacyTitle" />;
}
