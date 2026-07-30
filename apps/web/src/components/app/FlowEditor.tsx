"use client"

import { type KeyboardEvent, useCallback, useEffect, useRef, useState } from "react"
import ReactFlow, {
  Background,
  Handle,
  Position,
  Controls,
  MiniMap,
  ReactFlowProvider,
  addEdge,
  useNodesState,
  useEdgesState,
  useReactFlow,
  getConnectedEdges,
  type Node,
  type Edge,
  type Connection,
  type NodeTypes,
  type NodeProps,
} from "reactflow"
import "reactflow/dist/style.css"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Sheet, SheetContent, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Textarea } from "@/components/ui/textarea"
import { api } from "@/lib/api"
import { Check, Loader2, Save, Trash2 } from "lucide-react"
import { useTranslations } from "next-intl"

/* ── Node definitions (palette) ── */

const NODE_DEFS = [
  { type: "start", labelKey: "start", color: "gold", icon: "▶" },
  { type: "ai", labelKey: "ai", color: "lapis", icon: "✦" },
  { type: "message", labelKey: "message", color: "muted", icon: "✉" },
  { type: "condition", labelKey: "condition", color: "gold", icon: "◇" },
  { type: "action", labelKey: "action", color: "lapis", icon: "⚡" },
  { type: "delay", labelKey: "delay", color: "muted", icon: "⏱" },
  { type: "api", labelKey: "api", color: "lapis", icon: "{ }" },
  { type: "webhook", labelKey: "webhook", color: "muted", icon: "⇄" },
  { type: "handoff", labelKey: "handoff", color: "gold", icon: "☻" },
  { type: "finish", labelKey: "finish", color: "gold", icon: "✓" },
] as const

const colorMap: Record<string, { border: string; bg: string; text: string }> = {
  gold: { border: "#f2c661", bg: "rgba(242,198,97,0.08)", text: "#f2c661" },
  lapis: { border: "#2d7dd2", bg: "rgba(45,125,210,0.08)", text: "#4ba3ff" },
  muted: { border: "rgba(245,239,224,0.12)", bg: "rgba(255,255,255,0.02)", text: "#8993ab" },
}

/* ── Node data model ── */

type NodeData = {
  label: string
  nodeType: string
  config?: Record<string, string>
}

/* ── Which config fields each node type shows in the edit panel ── */

const CONFIG_FIELDS: Record<
  string,
  { key: string; type: "textarea" | "input" | "select" | "number"; options?: string[] }[]
> = {
  // Поле «Модель» убрано. Оно предлагало gemini-2.5-flash / gemini-2.5-pro /
  // gpt-4o-mini — ни одной из этих моделей в платформе нет, — и при этом
  // ничего не делало: модель всегда берётся из тарифа воркспейса
  // (getWorkspaceModel). То есть владелец выбирал несуществующее и получал
  // ощущение, что настройка не работает. Так и было.
  ai: [{ key: "prompt", type: "textarea" }],
  message: [{ key: "text", type: "textarea" }],
  condition: [{ key: "expression", type: "input" }],
  delay: [{ key: "seconds", type: "number" }],
  action: [
    { key: "url", type: "input" },
    { key: "method", type: "select", options: ["GET", "POST", "PUT", "DELETE"] },
  ],
  api: [
    { key: "url", type: "input" },
    { key: "method", type: "select", options: ["GET", "POST", "PUT", "DELETE"] },
  ],
  webhook: [{ key: "url", type: "input" }],
  handoff: [{ key: "department", type: "input" }],
}

/* ── Custom node renderer ── */

function CustomNode({ data, selected }: NodeProps) {
  const d = data as NodeData
  const def = NODE_DEFS.find((n) => n.type === d.nodeType)
  const c = def ? colorMap[def.color] : colorMap.muted
  return (
    <div
      style={{
        borderColor: selected ? "var(--primary)" : c.border,
        background: c.bg,
        color: c.text,
        boxShadow: selected ? "0 0 0 2px var(--primary)" : "none",
      }}
      className="px-4 py-2.5 rounded-xl border-2 text-xs font-medium flex items-center gap-2 min-w-[120px] transition-all"
    >
      {/* Точки соединения. Без них ReactFlow не даёт НАЧАТЬ перетаскивание
          связи и не рисует уже существующие рёбра: конструктор выглядел
          рабочим, но соединить два узла было физически невозможно, а
          сохранённый граф открывался рассыпанным. */}
      {d.nodeType !== "start" && (
        <Handle type="target" position={Position.Left} style={{ width: 10, height: 10 }} />
      )}
      <span className="text-sm">{def?.icon}</span>
      {d.label}
      {d.nodeType === "condition" ? (
        // Условие ветвится на два выхода. Подписи обязательны: иначе владелец
        // не знает, какая ветка сработает при «да».
        <>
          <Handle
            id="true"
            type="source"
            position={Position.Right}
            style={{ top: "30%", width: 10, height: 10, background: "var(--primary)" }}
          />
          <Handle
            id="false"
            type="source"
            position={Position.Right}
            style={{ top: "70%", width: 10, height: 10 }}
          />
        </>
      ) : (
        <Handle type="source" position={Position.Right} style={{ width: 10, height: 10 }} />
      )}
    </div>
  )
}

const nodeTypes: NodeTypes = { custom: CustomNode }

/* ── Main component ── */

export default function FlowEditor(props: {
  agentId: string
  initialNodes: Node[]
  initialEdges: Edge[]
  initialEnabled: boolean
}) {
  // ReactFlow hooks (useReactFlow, useNodesState, etc.) require a ReactFlow
  // store context. <ReactFlow> alone does NOT provide it to siblings — only
  // to its children — so any hook called in this component crashes with
  // "Seems like you have not used zustand provider as an ancestor". Wrapping
  // the inner component in <ReactFlowProvider> fixes it.
  return (
    <ReactFlowProvider>
      <FlowEditorInner {...props} />
    </ReactFlowProvider>
  )
}

function FlowEditorInner({
  agentId,
  initialNodes,
  initialEdges,
  initialEnabled,
}: {
  agentId: string
  initialNodes: Node[]
  initialEdges: Edge[]
  initialEnabled: boolean
}) {
  const t = useTranslations("workflowB")
  const tc = useTranslations("common")
  const [nodes, setNodes, onNodesChange] = useNodesState(initialNodes)
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialEdges)
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle")
  // Runtime switch. Autosave/manual save never send `enabled` (the API keeps
  // the stored value) — only the toggle does, so a debounce can't flip it.
  const [enabled, setEnabled] = useState(initialEnabled)
  const [toggleError, setToggleError] = useState(false)
  const [toggleErrorCode, setToggleErrorCode] = useState<"invalid" | "cannotReply" | "cycle">(
    "invalid",
  )
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Node edit panel state
  const [editNodeId, setEditNodeId] = useState<string | null>(null)
  const editNode = nodes.find((n) => n.id === editNodeId) ?? null

  // ReactFlow hooks for node deletion
  const { getNode, getEdges, deleteElements } = useReactFlow()

  const onConnect = useCallback(
    (params: Connection) => setEdges((eds) => addEdge({ ...params, animated: true }, eds)),
    [setEdges],
  )

  // Autosave (debounced) on change
  const triggerSave = useCallback(() => {
    if (saveTimer.current) clearTimeout(saveTimer.current)
    setSaveState("saving")
    saveTimer.current = setTimeout(async () => {
      try {
        await api.workflows.post({
          agentId,
          nodesJson: JSON.stringify(nodes),
          edgesJson: JSON.stringify(edges),
        })
        setSaveState("saved")
        setTimeout(() => setSaveState("idle"), 1500)
      } catch {
        setSaveState("idle")
      }
    }, 1000)
  }, [agentId, nodes, edges])

  // biome-ignore lint/correctness/useExhaustiveDependencies: triggerSave depends on nodes/edges via useCallback; including it would double-fire
  useEffect(() => {
    triggerSave()
  }, [nodes, edges])

  function addNode(type: string, labelKey: string) {
    const newNode: Node = {
      id: `${type}-${Date.now()}`,
      type: "custom",
      position: { x: Math.random() * 250 + 50, y: Math.random() * 250 + 50 },
      data: { label: t(`nodes.${labelKey}`), nodeType: type },
    }
    setNodes((nds) => [...nds, newNode])
  }

  async function toggleEnabled() {
    const next = !enabled
    setEnabled(next) // optimistic — reverted if the API refuses
    setToggleError(false)
    const { error } = await api.workflows.post({
      agentId,
      nodesJson: JSON.stringify(nodes),
      edgesJson: JSON.stringify(edges),
      enabled: next,
    })
    if (error) {
      // 422 invalid_graph (нет «Старта»), graph_cannot_reply (из старта не
      // дотянуться ни до одной отвечающей ноды) или graph_has_cycle (связь
      // замкнута назад). Последние два важно назвать своими словами: такой
      // сценарий не «не сохранился», а оставил бы клиента без ответа —
      // обычный автоответ включённый сценарий перехватывает целиком.
      const code = (error.value as { error?: string } | undefined)?.error
      setEnabled(!next)
      setToggleErrorCode(
        code === "graph_cannot_reply"
          ? "cannotReply"
          : code === "graph_has_cycle"
            ? "cycle"
            : "invalid",
      )
      setToggleError(true)
    }
  }

  function manualSave() {
    setSaveState("saving")
    api.workflows
      .post({
        agentId,
        nodesJson: JSON.stringify(nodes),
        edgesJson: JSON.stringify(edges),
      })
      .then(() => {
        setSaveState("saved")
        setTimeout(() => setSaveState("idle"), 1500)
      })
  }

  // Delete selected node + connected edges
  function deleteSelectedNode() {
    if (!editNodeId) return
    const node = getNode(editNodeId)
    if (!node) return
    const connectedEdges = getConnectedEdges([node], edges)
    const edgeIds = new Set(connectedEdges.map((e) => e.id))
    setEdges((eds) => eds.filter((e) => !edgeIds.has(e.id)))
    setNodes((nds) => nds.filter((n) => n.id !== editNodeId))
    setEditNodeId(null)
  }

  // Update node config from edit panel
  function updateNodeConfig(nodeId: string, updates: Partial<NodeData>) {
    setNodes((nds) =>
      nds.map((n) =>
        n.id === nodeId
          ? {
              ...n,
              data: {
                ...(n.data as NodeData),
                ...updates,
                config: {
                  ...((n.data as NodeData).config ?? {}),
                  ...(updates.config ?? {}),
                },
              },
            }
          : n,
      ),
    )
  }

  // Keyboard delete
  function onKeyDown(e: KeyboardEvent) {
    if ((e.key === "Delete" || e.key === "Backspace") && editNodeId) {
      // Don't intercept if focus is in an input/textarea
      const target = e.target as HTMLElement
      if (
        target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.tagName === "SELECT"
      ) {
        return
      }
      e.preventDefault()
      deleteSelectedNode()
    }
  }

  return (
    // Ниже lg сетка складывается в колонку, и фиксированная высота контейнера
    // доставалась палитре: полотну оставалось ~88px — редактировать сценарий
    // с телефона было физически невозможно. Поэтому на узких экранах контейнер
    // авто-высоты, палитра — горизонтальная лента, а полотну задана своя высота.
    <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[200px_1fr] lg:h-[calc(100vh-280px)] lg:min-h-[600px]">
      {/* Palette */}
      <div className="rounded-2xl border bg-card shadow-xs p-3 lg:p-4 shrink-0 overflow-x-auto lg:overflow-x-visible lg:overflow-y-auto">
        <p className="text-[10px] font-[var(--font-mono)] uppercase tracking-[0.2em] text-muted-foreground/70 mb-3">
          {t("palette")}
        </p>
        <div className="grid grid-rows-2 grid-flow-col auto-cols-[minmax(5.5rem,1fr)] gap-2 lg:grid-rows-none lg:grid-flow-row lg:grid-cols-2 lg:auto-cols-auto">
          {NODE_DEFS.map((n) => (
            <button
              type="button"
              key={n.type}
              onClick={() => addNode(n.type, n.labelKey)}
              style={{ borderColor: colorMap[n.color].border, color: colorMap[n.color].text }}
              className="rounded-lg border px-2 py-2.5 text-[11px] flex flex-col items-center gap-1 hover:scale-105 transition-transform"
            >
              <span className="text-sm">{n.icon}</span>
              {t(`nodes.${n.labelKey}`)}
            </button>
          ))}
        </div>
      </div>

      {/* Canvas */}
      <div
        className="rounded-2xl border bg-card shadow-xs overflow-hidden relative h-[62svh] min-h-[420px] lg:h-auto lg:min-h-0"
        onKeyDown={onKeyDown}
      >
        <div className="absolute top-3 right-3 z-10 flex flex-wrap items-center justify-end gap-2 max-w-[calc(100%-1.5rem)]">
          {toggleError && (
            <span className="text-[11px] text-destructive bg-background/80 px-2.5 py-1 rounded-full">
              {toggleErrorCode === "cannotReply"
                ? t("runtimeCannotReply")
                : toggleErrorCode === "cycle"
                  ? t("runtimeCycle")
                  : t("runtimeError")}
            </span>
          )}
          <button
            type="button"
            onClick={toggleEnabled}
            title={t("runtimeHint")}
            className={`flex items-center gap-1.5 text-xs px-3 py-1 rounded-full font-medium border transition-all duration-300 ${
              enabled
                ? "bg-success/10 text-success border-success/30"
                : "bg-background/80 text-muted-foreground border-border"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${enabled ? "bg-success" : "bg-muted-foreground/40"}`}
            />
            {enabled ? t("runtimeOn") : t("runtimeOff")}
          </button>
          {saveState === "saving" && (
            <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground bg-background/80 px-2.5 py-1 rounded-full">
              <Loader2 className="h-3 w-3 animate-spin" /> {t("saving")}
            </span>
          )}
          {saveState === "saved" && (
            <span className="flex items-center gap-1.5 text-[11px] text-success bg-background/80 px-2.5 py-1 rounded-full">
              <Check className="h-3 w-3" /> {t("saved")}
            </span>
          )}
          <button
            type="button"
            onClick={manualSave}
            className="flex items-center gap-1.5 text-xs bg-primary text-primary-foreground px-3 py-1 rounded-full font-medium hover:bg-primary/90 transition-all duration-300"
          >
            <Save className="h-3 w-3" /> {t("save")}
          </button>
        </div>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          nodeTypes={nodeTypes}
          onNodeDoubleClick={(_e, node) => setEditNodeId(node.id)}
          fitView
          proOptions={{ hideAttribution: true }}
        >
          <Background gap={20} size={1} color="rgba(245,239,224,0.06)" />
          <Controls className="!bg-card !border-border" />
          <MiniMap
            nodeColor={(n) => {
              const def = NODE_DEFS.find((d) => d.type === (n.data as NodeData)?.nodeType)
              return def ? colorMap[def.color].border : "#8993ab"
            }}
            maskColor="rgba(0,0,0,0.4)"
            className="!bg-card !border-border !rounded-lg"
          />
        </ReactFlow>
      </div>

      {/* Node Edit Panel — right Sheet */}
      <Sheet
        open={!!editNode}
        onOpenChange={(open) => {
          if (!open) setEditNodeId(null)
        }}
      >
        <SheetContent
          side="right"
          className="w-full overflow-y-auto sm:max-w-md"
          closeLabel={tc("close")}
        >
          {editNode && (
            <>
              <SheetHeader>
                <SheetTitle>{t("editTitle")}</SheetTitle>
                <p className="text-sm text-muted-foreground">
                  {t(`nodes.${(editNode.data as NodeData).nodeType}`)}
                </p>
              </SheetHeader>

              <div className="px-4 py-4 space-y-4">
                {/* Label — shown for ALL node types */}
                <div className="space-y-1.5">
                  <span className="block text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    {t("label")}
                  </span>
                  <Input
                    value={(editNode.data as NodeData).label}
                    onChange={(e) => updateNodeConfig(editNode.id, { label: e.target.value })}
                  />
                </div>

                {/* Type-specific config fields */}
                {CONFIG_FIELDS[(editNode.data as NodeData).nodeType]?.map((field) => {
                  const nodeData = editNode.data as NodeData
                  const val = nodeData.config?.[field.key] ?? ""
                  return (
                    <div key={field.key} className="space-y-1.5">
                      <span className="block text-xs font-medium uppercase tracking-wider text-muted-foreground">
                        {t(`fields.${field.key}` as never)}
                      </span>
                      {field.type === "textarea" && (
                        <Textarea
                          value={val}
                          onChange={(e) =>
                            updateNodeConfig(editNode.id, {
                              config: { [field.key]: e.target.value },
                            })
                          }
                          rows={4}
                        />
                      )}
                      {field.type === "input" && (
                        <Input
                          value={val}
                          onChange={(e) =>
                            updateNodeConfig(editNode.id, {
                              config: { [field.key]: e.target.value },
                            })
                          }
                        />
                      )}
                      {field.type === "number" && (
                        <Input
                          type="number"
                          value={val}
                          onChange={(e) =>
                            updateNodeConfig(editNode.id, {
                              config: { [field.key]: e.target.value },
                            })
                          }
                        />
                      )}
                      {field.type === "select" && field.options && (
                        <Select
                          value={val}
                          onValueChange={(v) =>
                            updateNodeConfig(editNode.id, { config: { [field.key]: v } })
                          }
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue placeholder="—" />
                          </SelectTrigger>
                          <SelectContent>
                            {field.options.map((opt) => (
                              <SelectItem key={opt} value={opt}>
                                {opt}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    </div>
                  )
                })}
              </div>

              <SheetFooter className="flex-row gap-2">
                <Button variant="destructive" onClick={deleteSelectedNode} className="gap-1.5">
                  <Trash2 className="h-4 w-4" />
                  {t("delete")}
                </Button>
                <Button onClick={() => setEditNodeId(null)} className="flex-1">
                  {t("save")}
                </Button>
              </SheetFooter>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  )
}
