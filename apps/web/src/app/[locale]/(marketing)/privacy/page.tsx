import { setRequestLocale } from "next-intl/server";
import LegalArticle from "@/components/landing/LegalArticle";

export default async function PrivacyPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <LegalArticle doc="privacy" locale={locale} titleKey="privacyTitle" />;
}
