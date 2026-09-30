"use client"

import { type KeyboardEvent, useCallback, useEffect, useId, useRef, useState } from "react"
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
  useNodesInitialized,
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
import { graphSnapshot, saveFailureKind } from "@/lib/workflow-graph"
import { Check, Loader2, Save, Trash2 } from "lucide-react"
import { useTranslations } from "next-intl"

/* ── Node definitions (palette) ── */

/**
 * Узлы — белые карточки, тип узнаётся по цветной точке и подписи: цвет
 * помогает найти узел глазами, но не единственный признак. Точки — токены
 * темы, поэтому держатся и в тёмной теме.
 */
const NODE_DEFS = [
  { type: "start", labelKey: "start", dot: "var(--foreground)" },
  { type: "ai", labelKey: "ai", dot: "var(--chart-2)" },
  { type: "message", labelKey: "message", dot: "var(--online)" },
  { type: "condition", labelKey: "condition", dot: "var(--brand)" },
  { type: "action", labelKey: "action", dot: "var(--chart-2)" },
  { type: "delay", labelKey: "delay", dot: "var(--muted-foreground)" },
  { type: "api", labelKey: "api", dot: "var(--chart-2)" },
  { type: "webhook", labelKey: "webhook", dot: "var(--muted-foreground)" },
  { type: "handoff", labelKey: "handoff", dot: "var(--warning)" },
  { type: "finish", labelKey: "finish", dot: "var(--muted-foreground)" },
] as const

/** Что показать под названием узла: главное поле его настроек. */
function nodeSummary(d: NodeData): string {
  const c = d.config ?? {}
  return (
    c.prompt ||
    c.text ||
    c.expression ||
    c.url ||
    c.department ||
    (c.seconds ? `${c.seconds} s` : "")
  )
}

/**
 * Невидимая зона захвата вокруг точки соединения. Сама точка — 10px схемы, а
 * на телефоне холст уменьшен: попасть пальцем в 4px было почти невозможно, и
 * связь не проводилась. Для пальца (pointer: coarse) зона ~38px схемы — это
 * ≥24px на экране при READABLE_ZOOM; для мыши хватает скромной, чтобы край
 * блока по-прежнему можно было тянуть и нажимать.
 */
const HANDLE_HIT =
  "before:absolute before:-inset-[5px] before:rounded-full before:content-[''] pointer-coarse:before:-inset-[14px]"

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
  const t = useTranslations("workflowB")
  const d = data as NodeData
  const def = NODE_DEFS.find((n) => n.type === d.nodeType)
  const summary = nodeSummary(d)
  const typeLabel = def ? t(`nodes.${def.labelKey}`) : d.nodeType
  const handle = {
    width: 10,
    height: 10,
    background: "var(--foreground)",
    border: "2px solid var(--card)",
  }
  // Имя, которого владелец не давал (пустое у заготовки и новых блоков), —
  // это название типа на текущем языке.
  const named = Boolean(d.label) && d.label !== typeLabel
  return (
    <div
      className={`flex w-[200px] flex-col gap-0.5 rounded-2xl border bg-card px-4 py-3 text-left shadow-[0_1px_3px_rgba(18,22,19,0.06)] transition-shadow ${
        selected ? "ring-2 ring-foreground" : ""
      }`}
    >
      {/* Точки соединения. Без них ReactFlow не даёт НАЧАТЬ перетаскивание
          связи и не рисует уже существующие рёбра: конструктор выглядел
          рабочим, но соединить два узла было физически невозможно, а
          сохранённый граф открывался рассыпанным. */}
      {d.nodeType !== "start" && (
        <Handle type="target" position={Position.Left} style={handle} className={HANDLE_HIT} />
      )}
      {/* Узел, которому не дали своего названия, зовётся по типу: тогда одна
          строка, а не «Старт / Старт». */}
      {!named ? (
        <span className="flex items-center gap-2 text-[15px] leading-snug font-bold text-foreground">
          <span className="size-2 rounded-[3px]" style={{ background: def?.dot }} aria-hidden />
          {typeLabel}
        </span>
      ) : (
        <>
          <span className="flex items-center gap-1.5 text-xs font-bold text-muted-foreground">
            <span className="size-2 rounded-[3px]" style={{ background: def?.dot }} aria-hidden />
            {typeLabel}
          </span>
          <span className="text-[15px] leading-snug font-bold text-foreground">{d.label}</span>
        </>
      )}
      {summary && (
        <span className="line-clamp-2 text-[13px] leading-snug text-muted-foreground">
          {summary}
        </span>
      )}
      {d.nodeType === "condition" ? (
        // Условие ветвится на два выхода. Подписи обязательны: иначе владелец
        // не знает, какая ветка сработает при «да».
        <>
          <Handle
            id="true"
            type="source"
            position={Position.Right}
            style={{ ...handle, top: "30%", background: "var(--online)" }}
            className={HANDLE_HIT}
          />
          <Handle
            id="false"
            type="source"
            position={Position.Right}
            style={{ ...handle, top: "70%" }}
            className={HANDLE_HIT}
          />
        </>
      ) : (
        <Handle type="source" position={Position.Right} style={handle} className={HANDLE_HIT} />
      )}
    </div>
  )
}

const nodeTypes: NodeTypes = { custom: CustomNode }

/**
 * Предупреждение React Flow 002 («created a new nodeTypes or edgeTypes
 * object») — ложное. nodeTypes и так объявлен на уровне модуля, а edgeTypes
 * мы не передаём вовсе. Причина в dev-режиме React 19: в StrictMode он
 * вызывает функцию useMemo дважды при монтировании, и reactflow 11 во втором
 * вызове видит «те же ключи ещё раз» — отсюда ровно два предупреждения, по
 * одному на nodeTypes и edgeTypes. В продакшен-сборке эта проверка вырезана.
 * Глушим только 002; остальные ошибки библиотеки идут в консоль как раньше —
 * и, как у встроенного обработчика reactflow, только в dev.
 */
function onFlowError(code: string, message: string) {
  if (code === "002" || process.env.NODE_ENV !== "development") return
  console.warn(`[React Flow] ${message}`)
}

/** Ширина карточки узла (w-[200px] в CustomNode) и запас между узлами. */
const NODE_WIDTH = 200
const NODE_HEIGHT = 80
const NODE_GAP = 24

/**
 * Меньше этого масштаба подписи блоков не читаются. На телефоне fitView
 * вписывал «Старт → ИИ → Финиш» в 330px холста при 0.42: текст ~6px, точки
 * связи 4px. На узком холсте открываемся в читаемом масштабе от «Старта», а
 * остальное — прокруткой холста; весь сценарий целиком — кнопкой масштаба.
 */
const READABLE_ZOOM = 0.7
/** Холст уже этого — телефонный: там и включается правило выше. */
const NARROW_CANVAS = 768

type SaveError = ReturnType<typeof saveFailureKind>

/**
 * Свободное место под новый узел: от точки `from` вниз, пока не перестанет
 * задевать существующие. Раньше позиция была случайной в квадрате 250×250 у
 * начала координат — новый блок ложился поверх «Старта» или «ИИ», и казалось,
 * что кнопка палитры ничего не добавила.
 */
function freeSpot(nodes: Node[], from: { x: number; y: number }) {
  const overlaps = (x: number, y: number) =>
    nodes.some((n) => {
      const w = n.width ?? NODE_WIDTH
      const h = n.height ?? NODE_HEIGHT
      return (
        x < n.position.x + w + NODE_GAP &&
        x + NODE_WIDTH + NODE_GAP > n.position.x &&
        y < n.position.y + h + NODE_GAP &&
        y + NODE_HEIGHT + NODE_GAP > n.position.y
      )
    })
  let { x, y } = from
  for (let i = 0; i < 40 && overlaps(x, y); i++) y += NODE_HEIGHT + NODE_GAP
  return { x, y }
}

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
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle")
  const [saveError, setSaveError] = useState<SaveError>("network")
  // Runtime switch. Autosave/manual save never send `enabled` (the API keeps
  // the stored value) — only the toggle does, so a debounce can't flip it.
  const [enabled, setEnabled] = useState(initialEnabled)
  const [toggleError, setToggleError] = useState(false)
  const [toggleErrorCode, setToggleErrorCode] = useState<
    "invalid" | "cannotReply" | "cycle" | "session" | "network"
  >("invalid")
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Снимок схемы, которая сейчас лежит в базе (или пришла с сервера). Пока
  // схема с ним совпадает, сохранять нечего: раньше автосохранение уходило
  // уже при открытии страницы — на замер узлов ReactFlow — и записывало
  // заготовку в базу без единого действия владельца.
  const savedSnapshot = useRef(graphSnapshot(initialNodes, initialEdges))
  // Номер последнего запроса: ответ устаревшего не должен перетирать статус.
  const saveSeq = useRef(0)

  // Node edit panel state
  const [editNodeId, setEditNodeId] = useState<string | null>(null)
  const editNode = nodes.find((n) => n.id === editNodeId) ?? null
  // Какой блок настраивали — чтобы вернуть на него фокус, когда панель
  // закроется: без этого фокус падал на body, и с клавиатуры терялось место.
  const lastEditedId = useRef<string | null>(null)
  const fieldId = useId()

  // ReactFlow hooks for node deletion
  const { getNode, getNodes, getZoom, setViewport, screenToFlowPosition, flowToScreenPosition } =
    useReactFlow()
  const canvasRef = useRef<HTMLDivElement>(null)
  // Высота нижней панели телефона (--app-bottom-nav из AppShell, 0 на md+):
  // холст уходит под неё, и то, что оказалось там, человек не видит.
  const bottomNavRef = useRef<HTMLDivElement>(null)
  // Кнопки «Выключен / Сохранить» лежат поверх холста — под ними блок тоже
  // не виден.
  const toolbarRef = useRef<HTMLDivElement>(null)
  const nodesInitialized = useNodesInitialized()
  const viewportReady = useRef(false)

  const onConnect = useCallback(
    (params: Connection) => setEdges((eds) => addEdge({ ...params, animated: true }, eds)),
    [setEdges],
  )

  /**
   * Сохраняет схему и честно говорит, получилось ли. Eden не бросает
   * исключений — ни на ответ с ошибкой, ни на обрыв сети, — всё приходит в
   * `error`. Раньше его не смотрели и писали «Сохранено» при 500, 401 и без
   * сети; владелец уходил, а правки пропадали.
   */
  async function persist(nodesNow: Node[], edgesNow: Edge[]) {
    const snapshot = graphSnapshot(nodesNow, edgesNow)
    const seq = ++saveSeq.current
    setSaveState("saving")
    const { error } = await api.workflows.post({
      agentId,
      nodesJson: JSON.stringify(nodesNow),
      edgesJson: JSON.stringify(edgesNow),
    })
    if (seq !== saveSeq.current) return
    if (error) {
      setSaveError(saveFailureKind(error.status))
      setSaveState("error")
      return
    }
    savedSnapshot.current = snapshot
    // Сессия и связь, выходит, на месте — их ошибка у тумблера устарела.
    setToggleError((shown) => shown && !["session", "network"].includes(toggleErrorCode))
    setSaveState("saved")
    setTimeout(() => setSaveState((s) => (s === "saved" ? "idle" : s)), 1500)
  }

  // Autosave (debounced) — только когда схема правда изменилась.
  // biome-ignore lint/correctness/useExhaustiveDependencies: persist берёт nodes/edges из аргументов; таймер перезапускается только на их изменение
  useEffect(() => {
    if (saveTimer.current) clearTimeout(saveTimer.current)
    if (graphSnapshot(nodes, edges) === savedSnapshot.current) return
    saveTimer.current = setTimeout(() => void persist(nodes, edges), 1000)
  }, [nodes, edges])

  // Первый вид холста. fitView вписывает всю схему, но на телефоне это 0.42 —
  // подписи не прочесть, в точки связи не попасть. Там начинаем со «Старта» в
  // читаемом масштабе, а дальше — прокрутка холста.
  // biome-ignore lint/correctness/useExhaustiveDependencies: один раз — когда ReactFlow измерил узлы и уже применил fitView
  useEffect(() => {
    if (!nodesInitialized || viewportReady.current) return
    viewportReady.current = true
    const box = visibleCanvasBox()
    if (!box || box.rect.width >= NARROW_CANVAS || getZoom() >= READABLE_ZOOM) return
    const all = getNodes()
    const anchor = all.find((n) => (n.data as NodeData)?.nodeType === "start") ?? all[0]
    if (!anchor) return
    const left = Math.min(...all.map((n) => n.position.x))
    const pad = 16
    // По вертикали — в середину ВИДИМОЙ части холста: на телефоне его низ
    // уходит под нижнюю панель, и блоки вставали ровно под неё.
    const anchorMid = anchor.position.y + (anchor.height ?? NODE_HEIGHT) / 2
    setViewport({
      zoom: READABLE_ZOOM,
      x: pad - left * READABLE_ZOOM,
      y: (box.top + box.bottom) / 2 - box.rect.top - anchorMid * READABLE_ZOOM,
    })
  }, [nodesInitialized])

  /**
   * Часть холста, которую сейчас видно: без прокрученного за край, без полосы
   * кнопок сверху и без нижней панели телефона.
   */
  function visibleCanvasBox() {
    const rect = canvasRef.current?.getBoundingClientRect()
    if (!rect) return null
    const top = Math.max(rect.top, 0, toolbarRef.current?.getBoundingClientRect().bottom ?? 0)
    const bottom = Math.min(
      rect.bottom,
      window.innerHeight - (bottomNavRef.current?.offsetHeight ?? 0),
    )
    // Холст целиком за краем экрана — ориентируемся на него весь.
    return bottom - top > NODE_HEIGHT
      ? { rect, left: rect.left, right: rect.right, top, bottom }
      : { rect, left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom }
  }

  function addNode(type: string) {
    // Новый блок — в центре того, что человек сейчас видит на холсте (а не у
    // начала координат, которое после прокрутки может быть за краем), и
    // ниже, если центр занят. Видимое — это без части холста под нижней
    // панелью телефона: раньше блок вставал ровно туда.
    const box = visibleCanvasBox()
    const center = box
      ? screenToFlowPosition({ x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 })
      : { x: NODE_WIDTH, y: NODE_HEIGHT }
    const position = freeSpot(nodes, {
      x: center.x - NODE_WIDTH / 2,
      y: center.y - NODE_HEIGHT / 2,
    })
    // Имя не задаём: пустое показывается как тип на текущем языке, и в базу
    // не попадает «Задержка», которую потом видят в узбекском кабинете.
    setNodes((nds) => [
      ...nds,
      {
        id: `${type}-${Date.now()}`,
        type: "custom",
        position,
        data: { label: "", nodeType: type },
      },
    ])
    if (!box) return
    // Центр занят, и freeSpot увёл блок ниже — за видимый край. Тогда
    // сдвигаем холст так, чтобы новый блок встал в середину видимого.
    const tl = flowToScreenPosition(position)
    const br = flowToScreenPosition({ x: position.x + NODE_WIDTH, y: position.y + NODE_HEIGHT })
    if (tl.x >= box.left && br.x <= box.right && tl.y >= box.top && br.y <= box.bottom) return
    const zoom = getZoom()
    setViewport(
      {
        zoom,
        x: (box.left + box.right) / 2 - box.rect.left - (position.x + NODE_WIDTH / 2) * zoom,
        y: (box.top + box.bottom) / 2 - box.rect.top - (position.y + NODE_HEIGHT / 2) * zoom,
      },
      { duration: 250 },
    )
  }

  async function toggleEnabled() {
    const next = !enabled
    setEnabled(next) // optimistic — reverted if the API refuses
    setToggleError(false)
    const snapshot = graphSnapshot(nodes, edges)
    const { error } = await api.workflows.post({
      agentId,
      nodesJson: JSON.stringify(nodes),
      edgesJson: JSON.stringify(edges),
      enabled: next,
    })
    if (error) {
      setEnabled(!next)
      // 422 invalid_graph (нет «Старта»), graph_cannot_reply (из старта не
      // дотянуться ни до одной отвечающей ноды) или graph_has_cycle (связь
      // замкнута назад). Последние два важно назвать своими словами: такой
      // сценарий не «не сохранился», а оставил бы клиента без ответа —
      // обычный автоответ включённый сценарий перехватывает целиком.
      // Остальное — не схема: истёкшая сессия или сервер/сеть. Раньше и их
      // сводили к «нужен блок „Старт“», хотя «Старт» на схеме был.
      const kind = saveFailureKind(error.status)
      const code = (error.value as { error?: string } | undefined)?.error
      setToggleErrorCode(
        kind !== "invalid"
          ? kind
          : code === "graph_cannot_reply"
            ? "cannotReply"
            : code === "graph_has_cycle"
              ? "cycle"
              : "invalid",
      )
      setToggleError(true)
      return
    }
    // Тумблер отправил и схему — она теперь тоже в базе, и прежняя ошибка
    // сохранения больше не про неё.
    savedSnapshot.current = snapshot
    setSaveState((s) => (s === "error" ? "idle" : s))
  }

  function manualSave() {
    if (saveTimer.current) clearTimeout(saveTimer.current)
    void persist(nodes, edges)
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

  function openNode(id: string) {
    lastEditedId.current = id
    setEditNodeId(id)
  }

  // Keyboard delete
  function onKeyDown(e: KeyboardEvent) {
    // Enter/пробел на блоке — как нажатие мышью: открыть настройки. Сам
    // ReactFlow по этим клавишам только выделяет блок, и с клавиатуры
    // настроить его было нельзя.
    if (e.key === "Enter" || e.key === " ") {
      const target = e.target as HTMLElement
      if (target.classList.contains("react-flow__node") && target.dataset.id) {
        e.preventDefault()
        openNode(target.dataset.id)
        return
      }
    }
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
    <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[210px_1fr] lg:grid-rows-[auto_minmax(0,1fr)] lg:h-[calc(100vh-280px)] lg:min-h-[600px]">
      {/* Как настроить и соединить блоки — словами, на виду: ни одиночное
          нажатие, ни перетаскивание от точки сами о себе не рассказывают. */}
      <p className="text-sm leading-normal text-muted-foreground lg:col-span-2">
        {t("canvasHint")}
      </p>
      {/* Palette */}
      <div className="shrink-0 overflow-x-auto rounded-[20px] border bg-card p-3 lg:overflow-x-visible lg:overflow-y-auto lg:p-4">
        <p className="mb-3 text-xs font-bold tracking-[0.08em] text-muted-foreground uppercase">
          {t("palette")}
        </p>
        <div className="flex gap-2 lg:flex-col">
          {NODE_DEFS.map((n) => (
            <button
              type="button"
              key={n.type}
              onClick={() => addNode(n.type)}
              className="flex h-11 shrink-0 items-center gap-2.5 rounded-[14px] border bg-card px-3.5 text-left text-[15px] font-bold text-foreground transition-colors hover:border-foreground/40"
            >
              <span
                className="size-2 shrink-0 rounded-[3px]"
                style={{ background: n.dot }}
                aria-hidden
              />
              {t(`nodes.${n.labelKey}`)}
            </button>
          ))}
        </div>
      </div>

      {/* Canvas */}
      <div
        ref={canvasRef}
        className="relative h-[62svh] min-h-[420px] overflow-hidden rounded-[20px] border bg-background/60 lg:h-auto lg:min-h-0"
        onKeyDown={onKeyDown}
      >
        <div
          ref={bottomNavRef}
          aria-hidden
          className="pointer-events-none invisible absolute w-0 h-(--app-bottom-nav,0px)"
        />
        <div
          ref={toolbarRef}
          className="absolute top-3 right-3 z-10 flex flex-wrap items-center justify-end gap-2 max-w-[calc(100%-1.5rem)]"
        >
          {toggleError && (
            <span
              role="alert"
              className="order-last rounded-2xl bg-card px-3 py-1.5 text-right text-xs font-bold text-destructive"
            >
              {toggleErrorCode === "cannotReply"
                ? t("runtimeCannotReply")
                : toggleErrorCode === "cycle"
                  ? t("runtimeCycle")
                  : toggleErrorCode === "session"
                    ? t("sessionExpired")
                    : toggleErrorCode === "network"
                      ? t("runtimeNetwork")
                      : t("runtimeError")}
            </span>
          )}
          <button
            type="button"
            onClick={toggleEnabled}
            title={t("runtimeHint")}
            className={`flex h-10 items-center gap-1.5 rounded-full border px-4 text-[13px] font-bold transition-colors ${
              enabled
                ? "border-transparent bg-online-soft text-link"
                : "bg-card text-muted-foreground hover:text-foreground"
            }`}
          >
            <span
              className={`size-2 rounded-full ${enabled ? "bg-online" : "bg-muted-foreground/40"}`}
            />
            {enabled ? t("runtimeOn") : t("runtimeOff")}
          </button>
          {saveState === "saving" && (
            <span className="flex items-center gap-1.5 rounded-full bg-card px-3 py-1.5 text-xs text-muted-foreground">
              <Loader2 className="h-3 w-3 animate-spin" /> {t("saving")}
            </span>
          )}
          {saveState === "saved" && (
            <span className="flex items-center gap-1.5 rounded-full bg-card px-3 py-1.5 text-xs font-bold text-link">
              <Check className="h-3 w-3" /> {t("saved")}
            </span>
          )}
          {/* Не сохранилось — так и пишем, и держим надпись, пока следующая
              попытка не пройдёт: правка ещё только в браузере. */}
          {saveState === "error" && (
            <span
              role="alert"
              className="order-last rounded-2xl bg-card px-3 py-1.5 text-right text-xs font-bold text-destructive"
            >
              {saveError === "session"
                ? t("sessionExpired")
                : saveError === "invalid"
                  ? t("saveInvalid")
                  : t("saveNetwork")}
            </span>
          )}
          <button
            type="button"
            onClick={manualSave}
            className="flex h-10 items-center gap-1.5 rounded-full bg-primary px-4 text-[13px] font-bold text-primary-foreground transition-colors hover:bg-primary/85"
          >
            <Save className="size-3.5" /> {t("save")}
          </button>
        </div>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          nodeTypes={nodeTypes}
          onError={onFlowError}
          // Настройки блока — одиночным нажатием. Было только двойным кликом
          // и без подсказки: на телефоне двойного тапа по узлу по сути нет,
          // и открыть настройки было нельзя. После перетаскивания click не
          // приходит (его гасит d3-drag), так что сдвинуть блок можно, не
          // открывая панель. Нажатие на точку соединения — не «настроить».
          onNodeClick={(event, node) => {
            if ((event.target as HTMLElement).closest(".react-flow__handle")) return
            openNode(node.id)
          }}
          // Отступ по краям и minZoom ниже умолчания (0.5): на телефоне
          // (холст ~330px) цепочка «Старт → ИИ → Финиш» шириной 680px в 0.5
          // не влезала, «Финиш» обрезался справа, а «Старт» лип к краю.
          fitView
          fitViewOptions={{ padding: 0.15 }}
          minZoom={0.25}
          proOptions={{ hideAttribution: true }}
        >
          <Background gap={18} size={1.5} color="var(--input)" />
          {/* Кнопки масштаба — под тему. Стили reactflow вне @layer и
              сильнее утилит, поэтому только через «!»: без них кнопки
              оставались белыми с чёрными значками на тёмной теме. */}
          <Controls className="!overflow-hidden !rounded-xl !border !bg-card !shadow-none [&>button]:!border-b-border [&>button]:!bg-card [&>button]:!text-foreground [&>button:hover]:!bg-secondary [&_svg]:!fill-current" />
          {/* Мини-карта на узком холсте закрывала бо́льшую его часть — там
              она не нужна: весь сценарий и так виден после fitView. */}
          <MiniMap
            nodeColor={(n) => {
              const def = NODE_DEFS.find((d) => d.type === (n.data as NodeData)?.nodeType)
              return def?.dot ?? "var(--muted-foreground)"
            }}
            maskColor="color-mix(in oklab, var(--foreground) 4%, transparent)"
            className="!rounded-xl !border !bg-card max-md:!hidden"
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
          // Фокус — обратно на блок, который настраивали. У панели нет своей
          // кнопки-триггера, и Radix ронял фокус на body. Блок удалили — на
          // первый блок схемы, чтобы с клавиатуры не начинать со страницы.
          onCloseAutoFocus={(e) => {
            const id = lastEditedId.current
            const el =
              (id
                ? canvasRef.current?.querySelector<HTMLElement>(
                    `.react-flow__node[data-id="${CSS.escape(id)}"]`,
                  )
                : null) ?? canvasRef.current?.querySelector<HTMLElement>(".react-flow__node")
            if (!el) return
            e.preventDefault()
            el.focus()
          }}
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
                  <label
                    htmlFor={`${fieldId}-label`}
                    className="block text-[13px] font-semibold text-foreground/80"
                  >
                    {t("label")}
                  </label>
                  {/* Пустое имя — блок зовётся по типу на языке кабинета. */}
                  <Input
                    id={`${fieldId}-label`}
                    placeholder={t(`nodes.${(editNode.data as NodeData).nodeType}` as never)}
                    value={(editNode.data as NodeData).label}
                    onChange={(e) => updateNodeConfig(editNode.id, { label: e.target.value })}
                  />
                </div>

                {/* Type-specific config fields */}
                {CONFIG_FIELDS[(editNode.data as NodeData).nodeType]?.map((field) => {
                  const nodeData = editNode.data as NodeData
                  const val = nodeData.config?.[field.key] ?? ""
                  const id = `${fieldId}-${field.key}`
                  return (
                    <div key={field.key} className="space-y-1.5">
                      <label
                        htmlFor={id}
                        className="block text-[13px] font-semibold text-foreground/80"
                      >
                        {t(`fields.${field.key}` as never)}
                      </label>
                      {field.type === "textarea" && (
                        <Textarea
                          id={id}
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
                          id={id}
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
                          id={id}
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
                          <SelectTrigger id={id} className="w-full">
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
