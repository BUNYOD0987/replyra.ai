import { getTranslations, setRequestLocale } from "next-intl/server";
import { getUser } from "@/lib/auth-server";
import { serverApi } from "@/lib/api-server";
import { redirect } from "next/navigation";
import PageHeader from "@/components/app/PageHeader";
import FlowEditor from "@/components/app/FlowEditor";
import EmptyState from "@/components/app/EmptyState";
import { Link } from "@/i18n/routing";
import { Plus, Workflow as WorkflowIcon } from "lucide-react";
import type { Node, Edge } from "reactflow";

export default async function WorkflowPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("workflowB");

  const user = await getUser();
  if (!user) redirect(`/${locale}/login`);

  const api = await serverApi();
  const { data: agents, error } = await api.agents.get();
  if (error) redirect(`/${locale}/login`);

  if (!agents || agents.length === 0) {
    return (
      <div>
        <PageHeader title={t("title")} subtitle={t("subtitle")} />
        <EmptyState
          icon={<WorkflowIcon className="h-6 w-6" />}
          title="Avval agent yarating"
          description="Workflow Builder ishlashi uchun kamida bitta agent kerak."
          action={
            <Link
              href="/app/agents/new"
              className="inline-flex items-center gap-2 rounded-full bg-[var(--color-gold)] px-5 py-2.5 text-sm font-semibold text-[var(--color-ink)] hover:bg-[var(--color-gold-soft)] transition-colors"
            >
              <Plus className="h-4 w-4" /> Yangi agent
            </Link>
          }
        />
      </div>
    );
  }

  // Use first agent's workflow (future: agent selector)
  const agent = agents[0];
  const { data: wf } = await api.workflows.get({ query: { agentId: agent.id } });

  const initialNodes: Node[] =
    wf && "nodesJson" in wf && wf.nodesJson
      ? JSON.parse(wf.nodesJson)
      : [
          {
            id: "start-1",
            type: "custom",
            position: { x: 80, y: 200 },
            data: { label: t("nodes.start"), nodeType: "start" },
          },
          {
            id: "ai-1",
            type: "custom",
            position: { x: 320, y: 200 },
            data: { label: t("nodes.ai"), nodeType: "ai" },
          },
          {
            id: "finish-1",
            type: "custom",
            position: { x: 560, y: 200 },
            data: { label: t("nodes.finish"), nodeType: "finish" },
          },
        ];

  const initialEdges: Edge[] =
    wf && "edgesJson" in wf && wf.edgesJson
      ? JSON.parse(wf.edgesJson)
      : [
          { id: "e1", source: "start-1", target: "ai-1", animated: true },
          { id: "e2", source: "ai-1", target: "finish-1", animated: true },
        ];

  return (
    <div>
      <PageHeader title={t("title")} subtitle={`${t("subtitle")} · ${agent.name}`} />
      <FlowEditor
        agentId={agent.id}
        initialNodes={initialNodes}
        initialEdges={initialEdges}
      />
    </div>
  );
}
