import { describe, expect, test } from "bun:test"
import {
  graphSnapshot,
  resolveWorkflowGraph,
  saveFailureKind,
  stripDefaultLabels,
} from "./workflow-graph"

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

const NAMES = {
  start: ["Старт", "Boshlash", "Start"],
  ai: ["ИИ", "AI"],
  finish: ["Финиш", "Tugatish", "Finish"],
}

const node = (id: string, nodeType: string, label: string) =>
  // biome-ignore lint/suspicious/noExplicitAny: тестовые заглушки вместо полных типов ReactFlow
  ({ id, type: "custom", position: { x: 0, y: 0 }, data: { label, nodeType } }) as any

describe("stripDefaultLabels", () => {
  test("имя, совпадающее с названием типа на любом языке, снимается", () => {
    // Заготовку, открытую по-русски, автосохранение записало как «Старт / ИИ /
    // Финиш» — в uz это превращалось в «Boshlash / Старт».
    const out = stripDefaultLabels(
      [node("a", "start", "Старт"), node("b", "ai", "AI"), node("c", "finish", " Tugatish ")],
      NAMES,
    )
    expect(out.map((n) => n.data.label)).toEqual(["", "", ""])
  })

  test("своё имя владельца не трогаем, даже если это имя другого типа", () => {
    const out = stripDefaultLabels(
      [node("a", "ai", "Консультант"), node("b", "ai", "Старт")],
      NAMES,
    )
    expect(out.map((n) => n.data.label)).toEqual(["Консультант", "Старт"])
  })

  test("узел без data или с незнакомым типом проходит как есть", () => {
    // biome-ignore lint/suspicious/noExplicitAny: узел из битого JSON
    const bare = { id: "x" } as any
    const unknown = node("y", "teleport", "Старт")
    expect(stripDefaultLabels([bare, unknown], NAMES)).toEqual([bare, unknown])
  })
})

describe("graphSnapshot", () => {
  test("замер и выделение узла — не изменение схемы", () => {
    // ReactFlow дописывает width/height/selected при первом рендере; раньше
    // это запускало автосохранение уже при открытии страницы.
    const before = [node("a", "start", "")]
    const after = [{ ...before[0], width: 200, height: 64, selected: true, dragging: false }]
    expect(graphSnapshot(after, [])).toBe(graphSnapshot(before, []))
  })

  test("сдвиг, новое имя и новая связь — изменение", () => {
    const base = [node("a", "start", ""), node("b", "ai", "")]
    const snap = graphSnapshot(base, [])
    const moved = [{ ...base[0], position: { x: 10, y: 0 } }, base[1]]
    const renamed = [base[0], node("b", "ai", "Консультант")]
    expect(graphSnapshot(moved, [])).not.toBe(snap)
    expect(graphSnapshot(renamed, [])).not.toBe(snap)
    // biome-ignore lint/suspicious/noExplicitAny: тестовая связь
    expect(graphSnapshot(base, [{ id: "e", source: "a", target: "b" } as any])).not.toBe(snap)
  })
})

describe("saveFailureKind", () => {
  test("истёкшая сессия, отказ схемы и всё остальное различаются", () => {
    expect(saveFailureKind(401)).toBe("session")
    expect(saveFailureKind(403)).toBe("session")
    expect(saveFailureKind(422)).toBe("invalid")
    // Eden отдаёт обрыв сети как status 503, а не исключение.
    expect(saveFailureKind(503)).toBe("network")
    expect(saveFailureKind(500)).toBe("network")
    expect(saveFailureKind(undefined)).toBe("network")
  })
})
