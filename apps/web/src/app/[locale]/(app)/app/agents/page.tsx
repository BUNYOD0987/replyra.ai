import { getTranslations, setRequestLocale } from "next-intl/server";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth-server";
import { serverApi } from "@/lib/api-server";
import PageHeader from "@/components/app/PageHeader";
import EmptyState from "@/components/app/EmptyState";
import { Bot } from "lucide-react";
import NewAgentSheet from "@/components/app/NewAgentSheet";
import AgentCard from "@/components/app/AgentCard";

export default async function AgentsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("agents");
  const tc = await getTranslations("common");

  const user = await getUser();
  if (!user) redirect(`/${locale}/login`);

  const api = await serverApi();
  const { data: agents, error } = await api.agents.get();
  if (error) {
    // Only auth failures go to login; anything else is an API problem.
    if (error.status === 401 || error.status === 403) {
      redirect(`/${locale}/login`);
    }
    return (
      <div>
        <PageHeader title={t("title")} subtitle={t("subtitle")} />
        <EmptyState icon={<Bot className="h-6 w-6" />} title={tc("loadError")} />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title={t("title")}
        subtitle={t("subtitle")}
        action={<NewAgentSheet label={t("new")} />}
      />

      {(!agents || agents.length === 0) ? (
        <EmptyState
          icon={<Bot className="h-6 w-6" />}
          title={t("empty")}
          action={<NewAgentSheet label={t("new")} />}
        />
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {agents.map((a) => (
            <AgentCard key={a.id} agent={a} />
          ))}
        </div>
      )}
    </div>
  );
}
