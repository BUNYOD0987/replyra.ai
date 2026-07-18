import { describe, expect, test } from "bun:test"
import {
  MAX_DELAY_SECONDS,
  clampDelaySeconds,
  evaluateCondition,
  interpolateTemplate,
  nextNodeIds,
  parseWorkflowGraph,
} from "../src/workflow"

/** Builder-shaped node: semantic type in data.nodeType, extras ignored. */
const node = (id: string, nodeType: string, config?: Record<string, string>) => ({
  id,
  type: "custom", // ReactFlow renderer type — must be ignored
  position: { x: 0, y: 0 },
  data: { label: id, nodeType, config },
})
const edge = (source: string, target: string) => ({ id: `${source}-${target}`, source, target })

describe("parseWorkflowGraph", () => {
  test("parses a builder graph and keeps edge order", () => {
    const nodes = JSON.stringify([
      node("s", "start"),
      node("c", "condition", { expression: "price" }),
      node("yes", "message", { text: "Прайс: …" }),
      node("no", "ai"),
    ])
    const edges = JSON.stringify([edge("s", "c"), edge("c", "yes"), edge("c", "no")])
    const parsed = parseWorkflowGraph(nodes, edges)
    if (!parsed.ok) throw new Error(parsed.error)
    expect(parsed.graph.startId).toBe("s")
    expect(parsed.graph.nodes.get("c")?.config.expression).toBe("price")
    // branch convention: [0] = true-branch, [1] = false-branch
    expect(nextNodeIds(parsed.graph, "c")).toEqual(["yes", "no"])
  })

  test("rejects graphs without a start node", () => {
    const parsed = parseWorkflowGraph(JSON.stringify([node("a", "ai")]), "[]")
    expect(parsed.ok).toBe(false)
  })

  test("rejects invalid JSON without throwing", () => {
    expect(parseWorkflowGraph("{oops", "[]").ok).toBe(false)
    expect(parseWorkflowGraph("[]", "null").ok).toBe(false)
  })

  test("drops dangling edges and malformed entries", () => {
    const nodes = JSON.stringify([node("s", "start"), node("f", "finish"), { bogus: true }])
    const edges = JSON.stringify([edge("s", "f"), edge("s", "ghost"), { source: 1 }])
    const parsed = parseWorkflowGraph(nodes, edges)
    if (!parsed.ok) throw new Error(parsed.error)
    expect(nextNodeIds(parsed.graph, "s")).toEqual(["f"])
  })

  test("keeps unknown node types for forward compatibility", () => {
    const nodes = JSON.stringify([node("s", "start"), node("x", "hologram")])
    const parsed = parseWorkflowGraph(nodes, JSON.stringify([edge("s", "x")]))
    if (!parsed.ok) throw new Error(parsed.error)
    expect(parsed.graph.nodes.get("x")?.type).toBe("hologram")
  })
})

describe("evaluateCondition", () => {
  test("matches any comma-separated term, case-insensitive", () => {
    // terms are substrings — stems match inflected forms («цен» → «ЦЕНУ»)
    expect(evaluateCondition("нарх, цен, price", { text: "Скажите ЦЕНУ пожалуйста" })).toBe(true)
    expect(evaluateCondition("нарх, price", { text: "salom" })).toBe(false)
  })

  test("supports the explicit contains: prefix and | separator", () => {
    expect(evaluateCondition("contains: salom|привет", { text: "Salom!" })).toBe(true)
  })

  test("blank expression is false (false-branch is the safe default)", () => {
    expect(evaluateCondition("", { text: "anything" })).toBe(false)
    expect(evaluateCondition("  ,  ", { text: "anything" })).toBe(false)
  })
})

describe("interpolateTemplate", () => {
  test("replaces known vars and blanks unknown ones", () => {
    expect(
      interpolateTemplate("Вы: {{text}} / AI: {{aiText}} {{missing}}", {
        text: "salom",
        aiText: "javob",
      }),
    ).toBe("Вы: salom / AI: javob ")
  })
})

describe("clampDelaySeconds", () => {
  test("clamps into [0, MAX]", () => {
    expect(clampDelaySeconds("30")).toBe(30)
    expect(clampDelaySeconds("-5")).toBe(0)
    expect(clampDelaySeconds("not a number")).toBe(0)
    expect(clampDelaySeconds(undefined)).toBe(0)
    expect(clampDelaySeconds("99999999")).toBe(MAX_DELAY_SECONDS)
  })
})
