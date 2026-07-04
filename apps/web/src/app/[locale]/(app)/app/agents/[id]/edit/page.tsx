import { getTranslations, setRequestLocale } from "next-intl/server";
import { getUser } from "@/lib/auth-server";
import { serverApi } from "@/lib/api-server";
import { notFound, redirect } from "next/navigation";
import PageHeader from "@/components/app/PageHeader";
import AgentForm from "@/components/app/AgentForm";
import { Link } from "@/i18n/routing";
import { ArrowLeft } from "lucide-react";

export default async function EditAgentPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("agents");

  const user = await getUser();
  if (!user) redirect(`/${locale}/login`);

  const api = await serverApi();
  const { data: agent } = await api.agents({ id }).get();
  if (!agent || "error" in agent) notFound();

  return (
    <div className="max-w-2xl">
      <Link
        href="/app/agents"
        className="inline-flex items-center gap-1.5 text-sm text-[var(--color-muted)] hover:text-[var(--color-silk)] mb-6 transition-colors"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        {t("title")}
      </Link>

      <PageHeader title={t("fields.name") + ": " + agent.name} />
      <AgentForm agent={agent} />
    </div>
  );
}
