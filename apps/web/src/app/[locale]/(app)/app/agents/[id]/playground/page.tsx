import { getTranslations, setRequestLocale } from "next-intl/server";
import { getUser } from "@/lib/auth-server";
import { serverApi } from "@/lib/api-server";
import { notFound, redirect } from "next/navigation";
import PageHeader from "@/components/app/PageHeader";
import Playground from "@/components/app/Playground";
import { Link } from "@/i18n/routing";
import { ArrowLeft } from "lucide-react";

export default async function PlaygroundPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("promptStudio");

  const user = await getUser();
  if (!user) redirect(`/${locale}/login`);

  const api = await serverApi();
  const { data: agent } = await api.agents({ id }).get();
  if (!agent || "error" in agent) notFound();

  return (
    <div className="max-w-3xl">
      <Link
        href="/app/agents"
        className="inline-flex items-center gap-1.5 text-sm text-[var(--color-muted)] hover:text-[var(--color-silk)] mb-6 transition-colors"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Agents
      </Link>

      <PageHeader title={t("title")} subtitle={`${agent.name} — ${t("test")}`} />
      <Playground agentId={agent.id} agentName={agent.name} />
    </div>
  );
}
