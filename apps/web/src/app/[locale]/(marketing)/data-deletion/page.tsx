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
  searchParams,
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ code?: string }>
}) {
  const { locale } = await params
  setRequestLocale(locale)
  // Сюда Meta ведёт пользователя после запроса на удаление данных
  // (POST /instagram/data-deletion в API отдаёт этот адрес с кодом).
  // Показываем только код нашего формата — чужую строку на страницу не пускаем.
  const { code } = await searchParams
  const confirmed = code && /^ig-[a-f0-9]{12}$/.test(code) ? code : null
  const t = confirmed ? await getTranslations({ locale, namespace: "legal" }) : null
  return (
    <>
      {confirmed && t && (
        <div className="mb-8 max-w-[72ch] rounded-[20px] border border-online/40 bg-online-soft/40 px-6 py-5">
          <p className="text-lg font-bold">{t("deletionConfirmedTitle")}</p>
          <p className="mt-1.5 text-[15px] leading-relaxed text-muted-foreground">
            {t("deletionConfirmedBody", { code: confirmed })}
          </p>
        </div>
      )}
      <LegalArticle doc="data-deletion" locale={locale} titleKey="deletionTitle" draft={false} />
    </>
  )
}
