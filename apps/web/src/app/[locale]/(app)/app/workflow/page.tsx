import AgentWorkflowSelector from "@/components/app/AgentWorkflowSelector"
import EmptyState from "@/components/app/EmptyState"
import FlowEditor from "@/components/app/FlowEditor"
import NewAgentSheet from "@/components/app/NewAgentSheet"
import PageHeader from "@/components/app/PageHeader"
import WorkflowRuns from "@/components/app/WorkflowRuns"
import { serverApi } from "@/lib/api-server"
import { getUser } from "@/lib/auth-server"
import { Workflow as WorkflowIcon } from "lucide-react"
import { getTranslations, setRequestLocale } from "next-intl/server"
import { redirect } from "next/navigation"
import type { Edge, Node } from "reactflow"

export default async function WorkflowPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ agentId?: string }>
}) {
  const { locale } = await params
  const { agentId: selectedAgentId } = await searchParams
  setRequestLocale(locale)
  const t = await getTranslations("workflowB")

  const user = await getUser()
  if (!user) redirect(`/${locale}/login`)

  const api = await serverApi()
  const { data: agents, error } = await api.agents.get()
  if (error) redirect(`/${locale}/login`)

  if (!agents || agents.length === 0) {
    return (
      <div>
        <PageHeader title={t("title")} subtitle={t("subtitle")} />
        <EmptyState
          icon={<WorkflowIcon className="h-6 w-6" />}
          title={t("emptyTitle")}
          description={t("emptyDesc")}
          action={<NewAgentSheet label={t("newAgent")} />}
        />
      </div>
    )
  }

  // Resolve agent: explicit ?agentId= param → fallback to first agent.
  const agent = agents.find((a) => a.id === selectedAgentId) ?? agents[0]

  const { data: wf } = await api.workflows.get({ query: { agentId: agent.id } })

  // Пустой массив — это НЕ сохранённый граф. Автосохранение записывает "[]"
  // при первом же открытии страницы, и дальше владелец видел чистый холст без
  // подсказки, с чего начать: заготовка Старт → AI → Финиш показывалась
  // ровно один раз в жизни и исчезала навсегда.
  const savedNodes: Node[] = wf && "nodesJson" in wf && wf.nodesJson ? JSON.parse(wf.nodesJson) : []
  const initialNodes: Node[] =
    savedNodes.length > 0
      ? savedNodes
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
        ]

  const initialEdges: Edge[] =
    wf && "edgesJson" in wf && wf.edgesJson
      ? JSON.parse(wf.edgesJson)
      : [
          { id: "e1", source: "start-1", target: "ai-1", animated: true },
          { id: "e2", source: "ai-1", target: "finish-1", animated: true },
        ]

  return (
    <div>
      <PageHeader title={t("title")} subtitle={`${t("subtitle")} · ${agent.name}`} />
      {agents.length > 1 && (
        <div className="mb-4">
          <AgentWorkflowSelector
            agents={agents.map((a) => ({ id: a.id, name: a.name }))}
            currentId={agent.id}
            label={t("selectAgent")}
          />
        </div>
      )}
      <FlowEditor
        agentId={agent.id}
        initialNodes={initialNodes}
        initialEdges={initialEdges}
        initialEnabled={Boolean(wf && "enabled" in wf && wf.enabled)}
      />
      <WorkflowRuns agentId={agent.id} />
    </div>
  )
}
