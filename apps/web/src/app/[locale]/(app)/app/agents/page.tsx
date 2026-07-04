import { getTranslations, setRequestLocale } from "next-intl/server";
import { getUser } from "@/lib/auth";
import { requireUserWorkspace } from "@/lib/services/workspace";
import { listAgents } from "@/lib/services/agents";
import PageHeader from "@/components/app/PageHeader";
import EmptyState from "@/components/app/EmptyState";
import { Link } from "@/i18n/routing";
import { Plus, Bot, Globe, MessageSquare } from "lucide-react";
import AgentCard from "@/components/app/AgentCard";

export default async function AgentsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("agents");

  const user = await getUser();
  const ws = await requireUserWorkspace(user!.id);
  const agents = await listAgents(ws.id);

  return (
    <div>
      <PageHeader
        title={t("title")}
        subtitle={t("subtitle")}
        action={
          <Link
            href="/app/agents/new"
            className="inline-flex items-center gap-2 rounded-full bg-[var(--color-gold)] px-5 py-2.5 text-sm font-semibold text-[var(--color-ink)] hover:bg-[var(--color-gold-soft)] transition-colors"
          >
            <Plus className="h-4 w-4" />
            {t("new")}
          </Link>
        }
      />

      {agents.length === 0 ? (
        <EmptyState
          icon={<Bot className="h-6 w-6" />}
          title={t("empty")}
          action={
            <Link
              href="/app/agents/new"
              className="inline-flex items-center gap-2 rounded-full bg-[var(--color-gold)] px-5 py-2.5 text-sm font-semibold text-[var(--color-ink)] hover:bg-[var(--color-gold-soft)] transition-colors"
            >
              <Plus className="h-4 w-4" />
              {t("new")}
            </Link>
          }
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
