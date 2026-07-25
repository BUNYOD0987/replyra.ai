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
