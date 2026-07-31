import { beforeEach, expect, mock, test } from "bun:test"
import * as aiActual from "@replyra/ai"
import * as schema from "@replyra/db/schema"
import * as queuesActual from "@replyra/queues"
import type { Job } from "bullmq"

/* ── Graph builders (builder-shaped JSON: nodeType inside data) ── */

const nodesJson = (defs: Array<[string, string, Record<string, string>?]>) =>
  JSON.stringify(
    defs.map(([id, type, config]) => ({
      id,
      type: "custom",
      position: { x: 0, y: 0 },
      data: { label: id, nodeType: type, config },
    })),
  )
const edgesJson = (pairs: Array<[string, string]>) =>
  JSON.stringify(pairs.map(([s, t]) => ({ id: `${s}-${t}`, source: s, target: t })))

const wfRow = (nodes: string, edges: string, enabled = true) => ({
  id: "wf1",
  workspaceId: "w1",
  agentId: "a1",
  name: "Main flow",
  nodesJson: nodes,
  edgesJson: edges,
  version: 1,
  enabled,
  updatedAt: new Date(),
})

/* ── Mocks (same isolation pattern as telegram-inbound.test.ts — CI runs
      each file in its own process because mock.module is process-global) ── */

// Sequential selects: [0] = workflow row; for an ai node also [1] = agent,
// [2] = ready knowledge source. Quota/model selects never happen (service
// module is mocked below).
const selectResults: unknown[][] = []
let selectCall = 0
const inserts: Array<{ table: unknown; values: Record<string, unknown> }> = []
const updates: Array<{ table: unknown; set: Record<string, unknown> }> = []

mock.module("@replyra/db", () => ({
  db: {
    select: (_sel?: unknown) => ({
      from: (_t: unknown) => ({
        where: (_w: unknown) => ({
          limit: async (_n: number) => selectResults[selectCall++] ?? [],
        }),
      }),
    }),
    insert: (table: unknown) => ({
      values: (v: Record<string, unknown>) => ({
        onConflictDoNothing: async (_cfg: unknown) => {
          inserts.push({ table, values: v })
        },
      }),
    }),
    update: (table: unknown) => ({
      set: (s: Record<string, unknown>) => ({
        where: async (_w: unknown) => {
          updates.push({ table, set: s })
        },
      }),
    }),
  },
  schema,
}))

const saveCalls: unknown[][] = []
mock.module("../src/services/conversation", () => ({
  loadConversationHistory: async () => [{ role: "user", content: "salom" }],
  saveConversationMessage: async (...args: unknown[]) => {
    saveCalls.push(args)
    return { inserted: true, text: args[2] }
  },
}))

let withinQuota = true
mock.module("../src/services/quota", () => ({
  isWithinQuota: async () => withinQuota,
  getWorkspaceModel: async () => "test/model",
}))

const aiCalls: Record<string, unknown>[] = []
// Спред реального модуля, а не голый объект: воркер импортирует ещё
// buildKnowledgeContext и defaultAgentSystemPrompt, и голый мок ломал файл
// целиком с ошибкой про «отсутствующий экспорт» у пакета, который его имеет.
// Ровно на этом уже спотыкался telegram-inbound.test.ts.
mock.module("@replyra/ai", () => ({
  ...aiActual,
  generateAgentReply: async (cfg: Record<string, unknown>) => {
    aiCalls.push(cfg)
    return { text: "javob", usage: { inputTokens: 10, outputTokens: 5 } }
  },
  // База знаний в этих тестах не участвует — пре-ретрив не должен ходить в БД.
  // Возвращаем директиву, а не null: реальная функция теперь всегда отдаёт
  // строку, и мок обязан повторять контракт, иначе тест зелёный на выдумке.
  buildKnowledgeContext: async () => aiActual.NO_KNOWLEDGE_DIRECTIVE,
}))

const addCalls: Array<{ queue: string; name: string; data: unknown; opts: unknown }> = []
mock.module("@replyra/queues", () => ({
  ...queuesActual,
  getQueue: (queue: string) => ({
    add: async (name: string, data: unknown, opts?: unknown) => {
      addCalls.push({ queue, name, data, opts })
      return { id: "queued" }
    },
  }),
}))

const { processWorkflow } = await import("../src/workers/workflow.worker")

const makeJob = (id: string, data: Record<string, unknown> = {}) =>
  ({
    id,
    data: {
      workflowId: "wf1",
      workspaceId: "w1",
      agentId: "a1",
      conversationId: "conv1",
      target: { channel: "telegram", botId: "b1", chatId: "555" },
      text: "salom",
      ...data,
    },
  }) as unknown as Job

const stepLogs = () =>
  inserts
    .filter((i) => i.table === schema.workflowRunSteps)
    .map((i) => `${i.values.nodeType}:${i.values.status}`)
const runStatusUpdates = () =>
  updates.filter((u) => u.table === schema.workflowRuns).map((u) => u.set.status)

beforeEach(() => {
  selectCall = 0
  selectResults.length = 0
  inserts.length = 0
  updates.length = 0
  saveCalls.length = 0
  aiCalls.length = 0
  addCalls.length = 0
  withinQuota = true
})

test("message flow: interpolates, persists with node dedupe key, enqueues outbound", async () => {
  selectResults[0] = [
    wfRow(
      nodesJson([
        ["s", "start"],
        ["m", "message", { text: "Siz yozdingiz: {{text}}" }],
        ["f", "finish"],
      ]),
      edgesJson([
        ["s", "m"],
        ["m", "f"],
      ]),
    ),
  ]

  const res = await processWorkflow(makeJob("job-1"))
  expect(res).toEqual({ ok: true })

  expect(saveCalls).toHaveLength(1)
  expect(saveCalls[0]).toEqual([
    "conv1",
    "assistant",
    "Siz yozdingiz: salom",
    { dedupeKey: "wf:job-1:m" },
  ])

  expect(addCalls).toHaveLength(1)
  expect(addCalls[0]?.queue).toBe(queuesActual.QUEUE.telegramOutbound)
  expect(addCalls[0]?.data).toEqual({
    botId: "b1",
    chatId: "555",
    conversationId: "conv1",
    text: "Siz yozdingiz: salom",
  })
  expect(addCalls[0]?.opts).toEqual({ jobId: "wf:job-1:m" })

  // run row uses the deterministic id; steps logged; run completed
  const run = inserts.find((i) => i.table === schema.workflowRuns)
  expect(run?.values.id).toBe("wfrun:job-1")
  expect(stepLogs()).toEqual(["start:ok", "message:ok", "finish:ok"])
  expect(runStatusUpdates()).toContain("completed")
})

test("condition: edge[0] on true, edge[1] on false", async () => {
  const graph = [
    nodesJson([
      ["s", "start"],
      ["c", "condition", { expression: "narx, цен" }],
      ["yes", "message", { text: "Прайс тут" }],
      ["no", "message", { text: "Чем помочь?" }],
    ]),
    edgesJson([
      ["s", "c"],
      ["c", "yes"],
      ["c", "no"],
    ]),
  ] as const

  selectResults[0] = [wfRow(graph[0], graph[1])]
  await processWorkflow(makeJob("job-2", { text: "Скажите цену" }))
  expect(saveCalls[0]?.[2]).toBe("Прайс тут")

  selectCall = 0
  selectResults[0] = [wfRow(graph[0], graph[1])]
  saveCalls.length = 0
  await processWorkflow(makeJob("job-3", { text: "salom" }))
  expect(saveCalls[0]?.[2]).toBe("Чем помочь?")
})

test("ai node: node prompt overrides, plan model, node-keyed usage + outbound", async () => {
  selectResults[0] = [
    wfRow(
      nodesJson([
        ["s", "start"],
        ["a", "ai", { prompt: "Sotuvchi bo'l" }],
        ["f", "finish"],
      ]),
      edgesJson([
        ["s", "a"],
        ["a", "f"],
      ]),
    ),
  ]
  // [1] — статус диалога: processWorkflow читает его перед выполнением, чтобы
  // не дописывать реплику в диалог, который уже забрал оператор.
  selectResults[1] = [{ status: "active" }]
  selectResults[2] = [{ id: "a1", name: "Agent", systemPrompt: "stored", temperature: 70 }]
  selectResults[3] = [{ id: "kb1" }]

  await processWorkflow(makeJob("job-4"))

  // Промпт ноды главнее промпта агента («stored») — но НЕ отменяет языковые
  // правила: раньше собственный промпт заменял системный целиком и уносил с
  // собой определение языка, из-за чего агент со своим промптом переставал
  // зеркалить язык клиента. Теперь ownPrompt идёт первым, правила — следом.
  const wfPrompt = aiCalls[0]?.systemPrompt as string
  expect(wfPrompt.startsWith("Sotuvchi bo'l")).toBe(true)
  expect(wfPrompt).not.toContain("stored")
  expect(wfPrompt).toContain("mijoz yozgan tilda javob bering")
  expect(aiCalls[0]?.model).toBe("test/model")
  expect(aiCalls[0]?.ragEnabled).toBe(true)

  expect(saveCalls[0]?.[2]).toBe("javob")
  expect(saveCalls[0]?.[3]).toEqual({ tokensIn: 10, tokensOut: 5, dedupeKey: "wf:job-4:a" })

  const usage = inserts.find((i) => i.table === schema.usageEvents)
  expect(usage?.values.dedupeKey).toBe("wf:job-4:a")
  expect(usage?.values.qty).toBe(1)

  expect(addCalls[0]?.opts).toEqual({ jobId: "wf:job-4:a" })
  expect((addCalls[0]?.data as { text: string }).text).toBe("javob")
})

test("ai node over quota: run ends, nothing is sent", async () => {
  withinQuota = false
  selectResults[0] = [
    wfRow(
      nodesJson([
        ["s", "start"],
        ["a", "ai"],
        ["m", "message", { text: "после ИИ" }],
      ]),
      edgesJson([
        ["s", "a"],
        ["a", "m"],
      ]),
    ),
  ]

  await processWorkflow(makeJob("job-5"))
  expect(saveCalls).toHaveLength(0)
  expect(addCalls).toHaveLength(0)
  expect(stepLogs()).toEqual(["start:ok", "ai:skipped"])
  expect(runStatusUpdates()).toContain("completed")
})

test("delay: schedules continuation with state, parks the run as waiting", async () => {
  selectResults[0] = [
    wfRow(
      nodesJson([
        ["s", "start"],
        ["d", "delay", { seconds: "60" }],
        ["m", "message", { text: "напоминание" }],
      ]),
      edgesJson([
        ["s", "d"],
        ["d", "m"],
      ]),
    ),
  ]

  await processWorkflow(makeJob("job-6"))

  // nothing sent in this segment — the continuation owns the rest
  expect(saveCalls).toHaveLength(0)
  expect(addCalls).toHaveLength(1)
  expect(addCalls[0]?.queue).toBe(queuesActual.QUEUE.workflow)
  // delay-<node>, не delay:<node>: BullMQ пропускает кастомные jobId с ':'
  // только при ровно трёх сегментах (см. workflow.worker.ts).
  expect(addCalls[0]?.opts).toEqual({ delay: 60_000, jobId: "wf:job-6:delay-d" })
  const cont = addCalls[0]?.data as Record<string, unknown>
  expect(cont.runId).toBe("wfrun:job-6")
  expect(cont.resumeNodeId).toBe("m")
  expect(cont.stepBase).toBe(2)
  expect(runStatusUpdates()).toContain("waiting")
})

test("resume segment: continues from resumeNodeId under the existing run", async () => {
  selectResults[0] = [
    wfRow(
      nodesJson([
        ["s", "start"],
        ["d", "delay", { seconds: "60" }],
        ["m", "message", { text: "напоминание" }],
      ]),
      edgesJson([
        ["s", "d"],
        ["d", "m"],
      ]),
    ),
  ]

  await processWorkflow(makeJob("job-7", { runId: "wfrun:job-6", resumeNodeId: "m", stepBase: 2 }))

  expect(saveCalls[0]?.[2]).toBe("напоминание")
  // dedupe keys are scoped to THIS job so the resumed send is idempotent too
  expect(saveCalls[0]?.[3]).toEqual({ dedupeKey: "wf:job-7:m" })
  const run = inserts.find((i) => i.table === schema.workflowRuns)
  expect(run?.values.id).toBe("wfrun:job-6") // reuses the original run row
  expect(runStatusUpdates()).toContain("completed")
})

test("handoff: parks the conversation for a human", async () => {
  selectResults[0] = [
    wfRow(
      nodesJson([
        ["s", "start"],
        ["h", "handoff", { department: "sales" }],
        ["f", "finish"],
      ]),
      edgesJson([
        ["s", "h"],
        ["h", "f"],
      ]),
    ),
  ]

  await processWorkflow(makeJob("job-8"))
  const conv = updates.find((u) => u.table === schema.conversations)
  expect(conv?.set.status).toBe("handoff")
  expect(stepLogs()).toEqual(["start:ok", "handoff:ok", "finish:ok"])
})

test("disabled workflow: dropped without side effects", async () => {
  selectResults[0] = [wfRow(nodesJson([["s", "start"]]), "[]", false)]
  const res = await processWorkflow(makeJob("job-9"))
  expect(res).toEqual({ ok: true })
  expect(inserts).toHaveLength(0)
  expect(addCalls).toHaveLength(0)
})

test("invalid graph: run is marked failed, nothing is sent", async () => {
  selectResults[0] = [wfRow(nodesJson([["a", "ai"]]), "[]")] // no start node
  await processWorkflow(makeJob("job-10"))
  expect(addCalls).toHaveLength(0)
  const failed = updates.find((u) => u.table === schema.workflowRuns && u.set.status === "failed")
  expect(failed?.set.error).toContain("graph")
})

test("unknown node type is walked through (newer builder than engine)", async () => {
  selectResults[0] = [
    wfRow(
      nodesJson([
        ["s", "start"],
        ["x", "hologram"],
        ["m", "message", { text: "жив" }],
      ]),
      edgesJson([
        ["s", "x"],
        ["x", "m"],
      ]),
    ),
  ]
  await processWorkflow(makeJob("job-11"))
  expect(stepLogs()).toEqual(["start:ok", "hologram:skipped", "message:ok"])
  expect(saveCalls[0]?.[2]).toBe("жив")
})

/**
 * Нода «Задержка» ставит продолжение сценария на минуты и часы вперёд. За это
 * время оператор мог забрать диалог себе — и раньше статус при возобновлении
 * не проверялся вовсе: человек уже вёл разговор сам, а бот через час дописывал
 * свою реплику поверх. Для клиента это два разных собеседника в одном чате.
 */
test("отложенный сегмент не пишет в диалог, забранный оператором", async () => {
  selectCall = 0
  saveCalls.length = 0
  aiCalls.length = 0
  selectResults[0] = [
    wfRow(
      nodesJson([
        ["s", "start"],
        ["a", "ai", { prompt: "Отвечай" }],
      ]),
      edgesJson([["s", "a"]]),
    ),
  ]
  selectResults[1] = [{ status: "handoff" }]

  await processWorkflow(makeJob("job-handoff"))

  expect(aiCalls.length).toBe(0)
  expect(saveCalls.length).toBe(0)
})
