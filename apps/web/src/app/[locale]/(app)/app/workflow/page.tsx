import { getTranslations, setRequestLocale } from "next-intl/server";
import { getUser } from "@/lib/auth";
import { requireUserWorkspace } from "@/lib/services/workspace";
import { listAgents } from "@/lib/services/agents";
import { getWorkflow } from "@/lib/services/workflows";
import PageHeader from "@/components/app/PageHeader";
import DemoBadge from "@/components/app/DemoBadge";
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
  const ws = await requireUserWorkspace(user!.id);
  const agents = await listAgents(ws.id);

  if (agents.length === 0) {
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
  const wf = await getWorkflow(ws.id, agent.id);

  const initialNodes: Node[] = wf?.nodesJson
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

  const initialEdges: Edge[] = wf?.edgesJson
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
