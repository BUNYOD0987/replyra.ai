/**
 * Workflow graph — the wire format the ReactFlow builder saves and the pure
 * helpers the runtime interprets it with.
 *
 * The builder (apps/web FlowEditor) stores ReactFlow state verbatim:
 * `nodesJson` = ReactFlow nodes where the semantic type lives in
 * `data.nodeType` and per-node settings in `data.config` (all string values);
 * `edgesJson` = plain `{ source, target }` links. Everything else ReactFlow
 * adds (positions, styles, handles) is presentation and ignored here.
 *
 * Branching convention: edges keep their array order from `edgesJson`. For a
 * `condition` node the FIRST outgoing edge is the true-branch and the SECOND
 * is the false-branch. The builder has a single source handle per node, so
 * order is the only signal available today; upgrading the builder to labelled
 * handles can layer on top without breaking this.
 *
 * This module is dependency-free and pure so the interpreter's graph logic is
 * testable without mocks and reusable by web (validation) and queue (runtime).
 */

export const WORKFLOW_NODE_TYPES = [
  "start",
  "ai",
  "message",
  "condition",
  "action",
  "delay",
  "api",
  "webhook",
  "handoff",
  "finish",
] as const
export type WorkflowNodeType = (typeof WORKFLOW_NODE_TYPES)[number]

export type WorkflowNode = {
  id: string
  /** Semantic type (`data.nodeType`). Unknown values are kept — the runtime
   *  walks through them as no-ops so an older engine tolerates newer graphs. */
  type: string
  label: string
  config: Record<string, string>
}

export type WorkflowGraph = {
  nodes: Map<string, WorkflowNode>
  /** Outgoing target ids per node, in `edgesJson` order (see branching note). */
  out: Map<string, string[]>
  startId: string
}

/** Cycle guard: one run may execute at most this many node steps, across
 *  delay suspensions (the continuation job carries the step counter). */
export const MAX_WORKFLOW_STEPS = 50

/** Delay node bounds (seconds): sub-second delays are pointless, and a cap of
 *  7 days keeps a mistyped value from parking a run for months. */
export const MAX_DELAY_SECONDS = 7 * 24 * 3600

const MAX_NODES = 200
const MAX_EDGES = 400

export type ParsedGraph = { ok: true; graph: WorkflowGraph } | { ok: false; error: string }

/** Parse the builder's stored JSON into a runtime graph. Never throws. */
export function parseWorkflowGraph(nodesJson: string, edgesJson: string): ParsedGraph {
  let rawNodes: unknown
  let rawEdges: unknown
  try {
    rawNodes = JSON.parse(nodesJson)
    rawEdges = JSON.parse(edgesJson)
  } catch {
    return { ok: false, error: "invalid JSON" }
  }
  if (!Array.isArray(rawNodes) || !Array.isArray(rawEdges)) {
    return { ok: false, error: "nodes/edges must be arrays" }
  }
  if (rawNodes.length > MAX_NODES) return { ok: false, error: `over ${MAX_NODES} nodes` }
  if (rawEdges.length > MAX_EDGES) return { ok: false, error: `over ${MAX_EDGES} edges` }

  const nodes = new Map<string, WorkflowNode>()
  for (const n of rawNodes) {
    if (typeof n !== "object" || n === null) continue
    const { id, data } = n as { id?: unknown; data?: unknown }
    if (typeof id !== "string" || id === "") continue
    const d = (typeof data === "object" && data !== null ? data : {}) as {
      nodeType?: unknown
      label?: unknown
      config?: unknown
    }
    const config: Record<string, string> = {}
    if (typeof d.config === "object" && d.config !== null) {
      for (const [k, v] of Object.entries(d.config)) {
        if (typeof v === "string") config[k] = v
      }
    }
    nodes.set(id, {
      id,
      type: typeof d.nodeType === "string" ? d.nodeType : "unknown",
      label: typeof d.label === "string" ? d.label : "",
      config,
    })
  }

  // Ветка условия определяется порядком рёбер (первое = «да»), но порядок
  // зависит от того, в каком порядке владелец их нарисовал. Редактор теперь
  // помечает выходы условия sourceHandle "true"/"false" — если пометка есть,
  // она главнее порядка: иначе «да» и «нет» менялись местами от того, какую
  // связь провели первой.
  const out = new Map<string, Array<{ target: string; branch?: string }>>()
  for (const e of rawEdges) {
    if (typeof e !== "object" || e === null) continue
    const { source, target, sourceHandle } = e as {
      source?: unknown
      target?: unknown
      sourceHandle?: unknown
    }
    if (typeof source !== "string" || typeof target !== "string") continue
    if (!nodes.has(source) || !nodes.has(target)) continue // dangling edge
    const list = out.get(source) ?? []
    list.push({ target, branch: typeof sourceHandle === "string" ? sourceHandle : undefined })
    out.set(source, list)
  }
  const ordered = new Map<string, string[]>()
  for (const [source, list] of out) {
    const marked = list.some((x) => x.branch === "true" || x.branch === "false")
    const sorted = marked
      ? [...list].sort((a, b) => (a.branch === "true" ? -1 : b.branch === "true" ? 1 : 0))
      : list
    ordered.set(
      source,
      sorted.map((x) => x.target),
    )
  }

  let startId: string | undefined
  for (const n of nodes.values()) {
    if (n.type === "start") {
      startId = n.id
      break
    }
  }
  if (!startId) return { ok: false, error: "no start node" }

  return { ok: true, graph: { nodes, out: ordered, startId } }
}

/** Outgoing target ids of a node, in branch order. */
export function nextNodeIds(graph: WorkflowGraph, nodeId: string): string[] {
  return graph.out.get(nodeId) ?? []
}

export type ConditionContext = {
  /** The customer message that triggered the run. */
  text: string
  /** Text of the last AI-node reply in this run, if any. */
  aiText?: string
}

/**
 * Evaluate a condition-node expression. Deliberately not an expression
 * language — no eval, no regex from user input. Supported forms (all
 * case-insensitive substring checks against the customer message):
 *
 *   `нарх, цен, price`             — true if the text contains any term
 *   `contains: нарх, цен`          — same, explicit prefix
 *
 * Terms are plain substrings — use word stems (`цен` matches «цена», «цену»,
 * «цены»), not full inflected forms. Empty/blank expression → false (the
 * false-branch is the safe default).
 */
export function evaluateCondition(expression: string, ctx: ConditionContext): boolean {
  const expr = expression.trim().replace(/^contains\s*:\s*/i, "")
  if (expr === "") return false
  const haystack = ctx.text.toLowerCase()
  return expr
    .split(/[,|]/)
    .map((t) => t.trim().toLowerCase())
    .filter((t) => t.length > 0)
    .some((t) => haystack.includes(t))
}

/** Replace `{{key}}` placeholders; unknown keys resolve to "". */
export function interpolateTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key: string) => vars[key] ?? "")
}

/** Clamp a delay-node `seconds` config into sane bounds; NaN → 0 (skip). */
export function clampDelaySeconds(raw: string | undefined): number {
  const n = Math.floor(Number(raw))
  if (!Number.isFinite(n) || n <= 0) return 0
  return Math.min(n, MAX_DELAY_SECONDS)
}

/** Ноды, которые действительно что-то делают для клиента: отвечают или зовут человека. */
const REPLYING_NODES = new Set(["ai", "message", "handoff"])

/**
 * Достижима ли из старта хотя бы одна нода, которая ответит клиенту.
 *
 * Включённый сценарий ПЕРЕХВАТЫВАЕТ обычный автоответ: inbound-воркер ставит
 * workflow-джобу и выходит, запасного пути нет. Поэтому граф «только Старт»
 * (а до появления точек соединения другой было и не построить) молча
 * выключал ответы вообще: клиент писал в Telegram и не получал ничего, а прогон
 * помечался «завершён». Проверяем это ДО включения, а не на живом клиенте.
 */
export function graphCanReply(graph: WorkflowGraph): boolean {
  const seen = new Set<string>()
  const stack = [graph.startId]
  while (stack.length > 0) {
    const id = stack.pop()
    if (!id || seen.has(id)) continue
    seen.add(id)
    const node = graph.nodes.get(id)
    if (node && REPLYING_NODES.has(node.type)) return true
    for (const next of nextNodeIds(graph, id)) stack.push(next)
  }
  return false
}

/**
 * Есть ли в графе цикл, достижимый из старта.
 *
 * Движок с циклом не справляется по построению: он идёт по рёбрам вперёд, и
 * единственная защита — бюджет в MAX_WORKFLOW_STEPS шагов. Для клиента это
 * выглядит так: он пишет в Telegram, включённый сценарий перехватывает
 * автоответ, прогон крутит петлю полсотни раз и падает с «step budget
 * exceeded». Ответа человек не получает вообще, а владелец видит только
 * красный прогон в истории — уже после того, как клиент ушёл.
 *
 * Собрать петлю в редакторе легко: соединить «Условие» обратно на ветку выше.
 * Поэтому цикл ловим при включении — там, где его ещё можно поправить.
 */
export function graphHasCycle(graph: WorkflowGraph): boolean {
  // Обход в глубину с тремя состояниями: 0 — не видели, 1 — в текущей ветке,
  // 2 — ветка полностью разобрана. Ребро в ноду из состояния 1 и есть цикл.
  const state = new Map<string, 0 | 1 | 2>()
  const stack: Array<{ id: string; entered: boolean }> = [{ id: graph.startId, entered: false }]
  while (stack.length > 0) {
    const frame = stack.pop()
    if (!frame) continue
    if (frame.entered) {
      state.set(frame.id, 2)
      continue
    }
    const seen = state.get(frame.id) ?? 0
    if (seen === 1) return true
    if (seen === 2) continue
    state.set(frame.id, 1)
    stack.push({ id: frame.id, entered: true })
    for (const next of nextNodeIds(graph, frame.id)) {
      if ((state.get(next) ?? 0) === 1) return true
      stack.push({ id: next, entered: false })
    }
  }
  return false
}
