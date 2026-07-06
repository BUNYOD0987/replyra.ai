import { getTranslations, setRequestLocale } from "next-intl/server";
import KnowledgeManager from "@/components/app/KnowledgeManager";
import PageHeader from "@/components/app/PageHeader";

export default async function KnowledgePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("knowledge");

  return (
    <div>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <KnowledgeManager />
    </div>
  );
}
