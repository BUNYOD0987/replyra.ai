import AgentWorkflowSelector from "@/components/app/AgentWorkflowSelector"
import EmptyState from "@/components/app/EmptyState"
import FlowEditor from "@/components/app/FlowEditor"
import NewAgentSheet from "@/components/app/NewAgentSheet"
import PageHeader from "@/components/app/PageHeader"
import RetryButton from "@/components/app/RetryButton"
import WorkflowRuns from "@/components/app/WorkflowRuns"
import { routing } from "@/i18n/routing"
import { serverApi } from "@/lib/api-server"
import { getUser, redirectToLogin } from "@/lib/auth-server"
import { buildAppPageMetadata } from "@/lib/seo"
import { resolveWorkflowGraph, stripDefaultLabels } from "@/lib/workflow-graph"
import { AlertCircle, Workflow as WorkflowIcon } from "lucide-react"
import { getTranslations, setRequestLocale } from "next-intl/server"
import type { Edge, Node } from "reactflow"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: "sidebar" })
  return buildAppPageMetadata(t("workflow"))
}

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
  const tc = await getTranslations("common")

  const user = await getUser()
  if (!user) return redirectToLogin(locale)

  const api = await serverApi()
  const { data: agents, error } = await api.agents.get()
  if (error) {
    // На вход — только когда сессии нет. Раньше туда же вела любая ошибка:
    // при сбое API владелец внезапно видел форму входа, будто его разлогинило.
    const status = Number(error.status)
    if (status === 401 || status === 403) return redirectToLogin(locale)
    return (
      <div>
        <PageHeader title={t("title")} subtitle={t("subtitle")} />
        <EmptyState
          icon={<AlertCircle className="h-6 w-6" />}
          title={tc("loadError")}
          action={<RetryButton />}
        />
      </div>
    )
  }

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
  // подсказки, с чего начать. То же правило обязано решать и судьбу связей:
  // раньше их выбирали по отдельному условию, и заготовка приезжала без
  // единой стрелки (см. resolveWorkflowGraph).
  //
  // Имена у заготовки пустые: редактор подписывает такой блок типом на языке
  // кабинета. Раньше здесь стояло t("nodes.*") — название на языке ПЕРВОГО
  // открытия, и после сохранения узбекский кабинет видел «Boshlash / Старт».
  const { nodes: resolvedNodes, edges: initialEdges } = resolveWorkflowGraph(
    wf && "nodesJson" in wf ? wf : null,
    {
      nodes: [
        {
          id: "start-1",
          type: "custom",
          position: { x: 80, y: 200 },
          data: { label: "", nodeType: "start" },
        },
        {
          id: "ai-1",
          type: "custom",
          position: { x: 320, y: 200 },
          data: { label: "", nodeType: "ai" },
        },
        {
          id: "finish-1",
          type: "custom",
          position: { x: 560, y: 200 },
          data: { label: "", nodeType: "finish" },
        },
      ],
      edges: [
        { id: "e1", source: "start-1", target: "ai-1", animated: true },
        { id: "e2", source: "ai-1", target: "finish-1", animated: true },
      ],
    },
  )
  // Уже сохранённые схемы несут такие «имена» в базе — снимаем их при
  // показе, сверяя с названиями типов на всех языках кабинета.
  const typeNames: Record<string, string[]> = {}
  for (const l of routing.locales) {
    const tl = await getTranslations({ locale: l, namespace: "workflowB" })
    for (const [type, name] of Object.entries(tl.raw("nodes") as Record<string, string>)) {
      typeNames[type] = [...(typeNames[type] ?? []), name]
    }
  }
  const initialNodes = stripDefaultLabels(resolvedNodes, typeNames)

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
