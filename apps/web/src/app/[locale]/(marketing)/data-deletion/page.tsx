import LegalArticle from "@/components/landing/LegalArticle"
import { buildPageMetadata } from "@/lib/seo"
import { getTranslations, setRequestLocale } from "next-intl/server"

/**
 * Инструкция по удалению данных. Обязательна для проверки приложения в Meta:
 * её адрес указывается в настройках приложения («User Data Deletion»), и
 * проверяющий заходит по ней читать. Заодно это честный ответ клиенту,
 * который хочет забрать свои данные.
 */

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: "legal" })
  return buildPageMetadata({
    locale,
    path: "/data-deletion",
    title: t("deletionTitle"),
    description: t("deletionDescription"),
  })
}

export default async function DataDeletionPage({
  params,
}: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  setRequestLocale(locale)
  return <LegalArticle doc="data-deletion" locale={locale} titleKey="deletionTitle" draft={false} />
}
