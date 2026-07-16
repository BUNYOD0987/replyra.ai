import { setRequestLocale } from "next-intl/server";
import LegalArticle from "@/components/landing/LegalArticle";

export default async function TermsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <LegalArticle doc="terms" locale={locale} titleKey="termsTitle" />;
}
