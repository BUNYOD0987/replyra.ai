import { describe, expect, test } from "bun:test"
import { resolveWorkflowGraph } from "./workflow-graph"

const TEMPLATE = {
  nodes: [{ id: "start-1" }, { id: "ai-1" }, { id: "finish-1" }],
  edges: [
    { id: "e1", source: "start-1", target: "ai-1" },
    { id: "e2", source: "ai-1", target: "finish-1" },
  ],
  // biome-ignore lint/suspicious/noExplicitAny: тестовые заглушки вместо полных типов ReactFlow
} as any

describe("resolveWorkflowGraph", () => {
  test("у нового агента заготовка приходит СО связями", () => {
    // API для агента без сценария отдаёт "[]" — непустую строку. Именно на ней
    // ломалось старое правило: ноды заготовки показывались, рёбра — нет, и
    // конструктор встречал владельца тремя блоками без стрелок.
    const g = resolveWorkflowGraph({ nodesJson: "[]", edgesJson: "[]" }, TEMPLATE)
    expect(g.nodes.length).toBe(3)
    expect(g.edges.length).toBe(2)
  })

  test("нет сохранённого сценария вообще — тоже заготовка целиком", () => {
    expect(resolveWorkflowGraph(null, TEMPLATE).edges.length).toBe(2)
    expect(resolveWorkflowGraph(undefined, TEMPLATE).edges.length).toBe(2)
  })

  test("сохранённый граф отдаётся как есть", () => {
    const g = resolveWorkflowGraph(
      {
        nodesJson: JSON.stringify([{ id: "a" }, { id: "b" }]),
        edgesJson: JSON.stringify([{ id: "e", source: "a", target: "b" }]),
      },
      TEMPLATE,
    )
    expect(g.nodes.map((n) => n.id)).toEqual(["a", "b"])
    expect(g.edges.length).toBe(1)
  })

  test("владелец намеренно разорвал связи — заготовка НЕ навязывается", () => {
    // Ноды есть, рёбер нет: это его выбор, а не пустое состояние. Подсунуть
    // сюда шаблонные стрелки значило бы переписать чужой сценарий.
    const g = resolveWorkflowGraph(
      { nodesJson: JSON.stringify([{ id: "a" }]), edgesJson: "[]" },
      TEMPLATE,
    )
    expect(g.nodes.length).toBe(1)
    expect(g.edges.length).toBe(0)
  })

  test("битый JSON не роняет страницу", () => {
    expect(
      resolveWorkflowGraph({ nodesJson: "{oops", edgesJson: "[]" }, TEMPLATE).edges.length,
    ).toBe(2)
  })
})
