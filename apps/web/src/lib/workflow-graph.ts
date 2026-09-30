import type { Edge, Node } from "reactflow"

/**
 * Что показать в конструкторе: сохранённый граф или заготовку.
 *
 * Одно решение на ноды И на рёбра. Раньше их принимали по разным правилам:
 * ноды подставлялись из заготовки при пустом массиве, а рёбра — только когда
 * edgesJson вообще отсутствует. Но API для агента без сценария отдаёт
 * `{ nodesJson: "[]", edgesJson: "[]" }` — строка непустая, поэтому рёбра
 * заготовки не подхватывались НИКОГДА. Каждый новый агент открывал «Сценарии»
 * тремя блоками без единой стрелки между ними: место первого знакомства с
 * конструктором выглядело сломанным, а автосохранение тут же закрепляло это
 * состояние в базе.
 */
export function resolveWorkflowGraph(
  saved: { nodesJson?: string; edgesJson?: string } | null | undefined,
  template: { nodes: Node[]; edges: Edge[] },
): { nodes: Node[]; edges: Edge[] } {
  const savedNodes = parse<Node>(saved?.nodesJson)
  if (savedNodes.length === 0) return template
  return { nodes: savedNodes, edges: parse<Edge>(saved?.edgesJson) }
}

function parse<T>(json: string | undefined): T[] {
  if (!json) return []
  try {
    const value = JSON.parse(json)
    return Array.isArray(value) ? (value as T[]) : []
  } catch {
    // Битый JSON в базе не должен ронять всю страницу «Сценарии».
    return []
  }
}

/**
 * Снимает с узлов имена, которые на самом деле — название их типа на одном из
 * языков кабинета («Старт», «Boshlash», «Start» у узла start).
 *
 * Заготовку и новые блоки раньше подписывали названием типа на языке, на
 * котором страницу открыли впервые, и автосохранение тут же писало это в
 * базу. Открыв «Сценарии» по-узбекски, владелец видел «Boshlash / Старт»:
 * тип на языке интерфейса и русское «имя», которое он не давал. Пустое имя
 * редактор подписывает типом на текущем языке. Имена, которые владелец дал
 * сам, не трогаем.
 */
export function stripDefaultLabels(
  nodes: Node[],
  defaultNames: Record<string, readonly string[]>,
): Node[] {
  return nodes.map((n) => {
    const data = n.data as { label?: unknown; nodeType?: unknown } | undefined
    if (typeof data?.label !== "string" || typeof data.nodeType !== "string") return n
    const names = defaultNames[data.nodeType]
    return names?.includes(data.label.trim()) ? { ...n, data: { ...data, label: "" } } : n
  })
}

/**
 * Схема без того, что ReactFlow дописывает сам: размеров узлов, выделения,
 * флага перетаскивания. По этому снимку редактор решает, есть ли что
 * сохранять: раньше автосохранение срабатывало уже при открытии страницы —
 * на замер узлов, — и заготовка ложилась в базу без единого действия
 * владельца.
 */
export function graphSnapshot(nodes: Node[], edges: Edge[]): string {
  return JSON.stringify([
    nodes.map((n) => [n.id, n.type, n.position, n.data]),
    edges.map((e) => [e.id, e.source, e.target, e.sourceHandle ?? null, e.targetHandle ?? null]),
  ])
}

/**
 * Почему API не принял схему — от этого зависит, что сказать владельцу.
 * Eden не бросает исключений: и ответ сервера с ошибкой, и обрыв сети
 * (status 503) приходят в `error`. Раньше его не проверяли, и редактор писал
 * «Сохранено», когда ничего не сохранилось.
 */
export function saveFailureKind(status: unknown): "session" | "invalid" | "network" {
  const code = Number(status)
  if (code === 401 || code === 403) return "session"
  // 422 — сценарий включён, а схема в таком виде не ответит клиенту.
  if (code === 422) return "invalid"
  return "network"
}
