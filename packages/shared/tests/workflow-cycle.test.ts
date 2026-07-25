import { describe, expect, test } from "bun:test"
import { graphHasCycle, parseWorkflowGraph } from "../src/workflow"

/**
 * Петлю в сценарии движок не переживает: он идёт вперёд по рёбрам, и
 * единственная защита — бюджет шагов. Для клиента это молчание вместо ответа.
 * Ловим при включении, а не на живом человеке.
 */
function graph(
  nodes: Array<{ id: string; type: string }>,
  edges: Array<{ source: string; target: string }>,
) {
  const parsed = parseWorkflowGraph(
    JSON.stringify(nodes.map((n) => ({ id: n.id, data: { nodeType: n.type } }))),
    JSON.stringify(edges.map((e, i) => ({ id: `e${i}`, ...e }))),
  )
  if (!parsed.ok) throw new Error(parsed.error)
  return parsed.graph
}

describe("graphHasCycle", () => {
  test("линейный сценарий — цикла нет", () => {
    expect(
      graphHasCycle(
        graph(
          [
            { id: "s", type: "start" },
            { id: "m", type: "message" },
            { id: "f", type: "finish" },
          ],
          [
            { source: "s", target: "m" },
            { source: "m", target: "f" },
          ],
        ),
      ),
    ).toBe(false)
  })

  test("ветвление, сходящееся в одну ноду, — не цикл", () => {
    // Ромб: две ветки условия ведут в общий финал. Обход, который просто
    // помечает «уже видели», принял бы это за петлю и запретил бы нормальный
    // сценарий — самый частый способ сломать проверку.
    expect(
      graphHasCycle(
        graph(
          [
            { id: "s", type: "start" },
            { id: "c", type: "condition" },
            { id: "a", type: "message" },
            { id: "b", type: "message" },
            { id: "f", type: "finish" },
          ],
          [
            { source: "s", target: "c" },
            { source: "c", target: "a" },
            { source: "c", target: "b" },
            { source: "a", target: "f" },
            { source: "b", target: "f" },
          ],
        ),
      ),
    ).toBe(false)
  })

  test("условие, замкнутое обратно наверх, — цикл", () => {
    expect(
      graphHasCycle(
        graph(
          [
            { id: "s", type: "start" },
            { id: "m", type: "message" },
            { id: "c", type: "condition" },
          ],
          [
            { source: "s", target: "m" },
            { source: "m", target: "c" },
            { source: "c", target: "m" },
          ],
        ),
      ),
    ).toBe(true)
  })

  test("нода, ссылающаяся на саму себя, — цикл", () => {
    expect(
      graphHasCycle(
        graph(
          [
            { id: "s", type: "start" },
            { id: "m", type: "message" },
          ],
          [
            { source: "s", target: "m" },
            { source: "m", target: "m" },
          ],
        ),
      ),
    ).toBe(true)
  })

  test("петля в стороне от старта не блокирует сценарий", () => {
    // Движок туда никогда не попадёт, а запрет на сохранение выглядел бы для
    // владельца как отказ без причины: нода на холсте, но не подключена.
    expect(
      graphHasCycle(
        graph(
          [
            { id: "s", type: "start" },
            { id: "f", type: "finish" },
            { id: "x", type: "message" },
            { id: "y", type: "message" },
          ],
          [
            { source: "s", target: "f" },
            { source: "x", target: "y" },
            { source: "y", target: "x" },
          ],
        ),
      ),
    ).toBe(false)
  })
})
