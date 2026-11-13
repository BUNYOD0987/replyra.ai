import { beforeEach, expect, mock, spyOn, test } from "bun:test"
import * as aiActual from "@replyra/ai"
import * as schema from "@replyra/db/schema"
import { telegramOutboundPayload } from "@replyra/queues"
import * as queuesActual from "@replyra/queues"
import type { Job } from "bullmq"
import * as alertsActual from "../src/services/owner-alerts"
import * as burstActual from "../src/services/telegram-burst"

// Sequential results: 1st select = agents lookup, 2nd = ready knowledge source.
const selectResults: unknown[][] = [
  [{ id: "a1", name: "Agent", systemPrompt: null, model: null, temperature: 70 }],
  [{ id: "kb1" }],
]
let selectCall = 0
const usageInserts: Record<string, unknown>[] = []
const usageConflicts: unknown[] = []
const updateSets: Record<string, unknown>[] = []

mock.module("@replyra/db", () => ({
  db: {
    select: (_sel?: unknown) => ({
      from: (_t: unknown) => ({
        where: (_w: unknown) => ({
          limit: async (_n: number) => selectResults[selectCall++] ?? [],
        }),
        // Ветка с join — это проверка бана владельца (services/workspace-ban).
        // Своя, а не из selectResults: иначе она съедала бы элемент
        // последовательности и сдвигала ответы на agents/knowledge.
        // Пустой массив = владелец не забанен, обычный случай этих тестов.
        innerJoin: (_t2: unknown, _on: unknown) => ({
          where: (_w: unknown) => ({
            limit: async (_n: number) => [],
          }),
        }),
      }),
    }),
    insert: (_t: unknown) => ({
      values: (v: Record<string, unknown>) => ({
        onConflictDoNothing: async (cfg: unknown) => {
          usageInserts.push(v)
          usageConflicts.push(cfg)
        },
      }),
    }),
    update: (_t: unknown) => ({
      set: (v: Record<string, unknown>) => ({
        where: async (_w: unknown) => {
          updateSets.push(v)
        },
      }),
    }),
  },
  schema,
}))

const saveCalls: unknown[][] = []
// When set, simulates a stall-retry: the assistant row already exists, so the
// save is a no-op that returns the FIRST run's persisted text.
let storedAssistantText: string | null = null
// "handoff" parks the conversation with a human — no auto-reply of any kind.
let convStatus = "active"
// "qr" — гость пришёл с QR-таблички в заведении.
let convSource: string | null = null
mock.module("../src/services/telegram-conversation", () => ({
  loadTelegramConversation: async () => ({ id: "conv1", status: convStatus, source: convSource }),
  loadHistory: async () => [{ role: "user", content: "salom" }],
  saveTelegramMessage: async (...args: unknown[]) => {
    saveCalls.push(args)
    if (storedAssistantText !== null && args[1] === "assistant") {
      return { inserted: false, text: storedAssistantText }
    }
    return { inserted: true, text: args[2] }
  },
}))

mock.module("../src/services/crm-sync", () => ({
  syncLeadIfNew: async () => undefined,
}))

// null → direct AI path (the default); a row → the workflow engine takes over.
let enabledWorkflow: { id: string } | null = null
mock.module("../src/services/workflows", () => ({
  getEnabledWorkflow: async () => enabledWorkflow,
}))

// Спред реального модуля, как у @replyra/queues ниже, а не голый объект с
// одним ключом. Голый мок ломался молча и не там: воркер импортирует ещё и
// defaultAgentSystemPrompt, и как только тот появился в цепочке импортов,
// файл падал на «Export named 'defaultAgentSystemPrompt' not found» — ошибка
// про экспорт пакета, хотя пакет его экспортирует. Подменяем только то, что
// действительно нужно подменить: сетевой вызов модели.
type ReplyCfg = {
  systemPrompt: string
  conversationId?: string | null
  channel?: string
  question?: string
}
const replyCalls: Array<{ cfg: ReplyCfg; history: unknown }> = []
// true — модель вызвала requestHuman (передала диалог человеку).
let replyHandedOff = false
// Что «ответила» модель.
let replyText = "javob"
// Id заказа, который агент сохранил в этом ходе (createOrder), или null.
let replyOrderId: string | null = null
mock.module("@replyra/ai", () => ({
  ...aiActual,
  generateAgentReply: async (cfg: ReplyCfg, history: unknown) => {
    replyCalls.push({ cfg, history })
    return {
      text: replyText,
      usage: { inputTokens: 100, outputTokens: 50 },
      handedOff: replyHandedOff,
      blocked: false,
      orderId: replyOrderId,
    }
  },
}))

// Оповещение владельца уходит в его Telegram-бот; здесь — был ли вызов.
const alertCalls: Array<Record<string, unknown>> = []
const orderAlertCalls: Array<Record<string, unknown>> = []
mock.module("../src/services/owner-alerts", () => ({
  ...alertsActual,
  alertOwner: async (args: Record<string, unknown>) => {
    alertCalls.push(args)
    return true
  },
  alertOwnerAboutOrder: async (args: Record<string, unknown>) => {
    orderAlertCalls.push(args)
    return true
  },
}))

// Голосовое/фото → текст. Скачивание и модель проверяются в
// telegram-media.test.ts; здесь — что воркер делает с результатом.
type MediaResult = Awaited<ReturnType<typeof import("../src/services/telegram-media").mediaToText>>
let mediaResult: MediaResult = { ok: false, reason: "failed" }
const mediaCalls: unknown[] = []
mock.module("../src/services/telegram-media", () => ({
  mediaToText: async (d: unknown) => {
    mediaCalls.push(d)
    return mediaResult
  },
}))

// Потолок ответов на один чат в час: счётчик живёт в Redis и проверяется в
// reply-cap.test.ts; здесь — что воркер делает, когда потолок выбран.
let replyCap = { allowed: true, bucket: 100 }
const capCalls: string[] = []
mock.module("../src/services/reply-cap", () => ({
  takeReplySlot: async (conversationId: string) => {
    capCalls.push(conversationId)
    return replyCap
  },
}))

// Серия сообщений: что лежит в Redis и кто последний — проверяется в
// telegram-burst.test.ts; здесь — что воркер делает с серией.
const stashCalls: Array<{ text: string; token: string; waitMs: number }> = []
let burstParts: Array<Record<string, unknown>> | null = null
mock.module("../src/services/telegram-burst", () => ({
  ...burstActual,
  stashBurstMessage: async (d: { text: string }, token: string, waitMs: number) => {
    stashCalls.push({ text: d.text, token, waitMs })
    return { delayMs: waitMs }
  },
  takeBurst: async () => burstParts,
}))

// Отметка «владелец сам ведёт чат» живёт в Redis; здесь — стоит ли она.
let chatHeld = false
mock.module("../src/services/telegram-hold", () => ({
  isChatHeld: async () => chatHeld,
}))

const addCalls: Array<{ name: string; data: unknown; opts: unknown }> = []
mock.module("@replyra/queues", () => ({
  ...queuesActual,
  getQueue: () => ({
    add: async (name: string, data: unknown, opts?: unknown) => {
      addCalls.push({ name, data, opts })
      return { id: "queued" }
    },
  }),
}))

const { processTelegramInbound } = await import("../src/workers/telegram-inbound.worker")

beforeEach(() => {
  selectCall = 0
  selectResults[0] = [{ id: "a1", name: "Agent", systemPrompt: null, model: null, temperature: 70 }]
  selectResults[1] = [{ id: "kb1" }]
  storedAssistantText = null
  convStatus = "active"
  convSource = null
  updateSets.length = 0
  enabledWorkflow = null
  saveCalls.length = 0
  addCalls.length = 0
  usageInserts.length = 0
  usageConflicts.length = 0
  replyCalls.length = 0
  replyHandedOff = false
  replyText = "javob"
  replyOrderId = null
  orderAlertCalls.length = 0
  replyCap = { allowed: true, bucket: 100 }
  capCalls.length = 0
  stashCalls.length = 0
  burstParts = null
  chatHeld = false
  alertCalls.length = 0
  mediaCalls.length = 0
  mediaResult = { ok: false, reason: "failed" }
})

test("inbound writes and outbound enqueue are idempotent per job.id", async () => {
  const job = {
    id: "job-42",
    data: { botId: "b1", workspaceId: "w1", agentId: "a1", chatId: "555", text: "salom" },
  } as unknown as Job

  const res = await processTelegramInbound(job)
  expect(res).toEqual({ ok: true })

  // user + assistant messages carry job-scoped dedupe keys
  expect(saveCalls[0]).toEqual(["conv1", "user", "salom", { dedupeKey: "tg-in:job-42:user" }])
  expect(saveCalls[1]?.[0]).toBe("conv1")
  expect(saveCalls[1]?.[1]).toBe("assistant")
  expect(saveCalls[1]?.[2]).toBe("javob")
  expect(saveCalls[1]?.[3]).toEqual({
    tokensIn: 100,
    tokensOut: 50,
    dedupeKey: "tg-in:job-42:assistant",
  })

  // usage event is inserted with ON CONFLICT DO NOTHING on its dedupe key.
  // qty = 1 (meters by message, not tokens) matching the plan copy "xabar/oy".
  expect(usageInserts[0]?.dedupeKey).toBe("tg-in:job-42")
  expect(usageInserts[0]?.qty).toBe(1)
  expect(usageConflicts[0]).toEqual({ target: schema.usageEvents.dedupeKey })

  // outbound enqueue uses a deterministic jobId so BullMQ drops retried adds
  expect(addCalls).toHaveLength(1)
  expect(addCalls[0]?.name).toBe("outbound")
  expect(addCalls[0]?.data).toEqual({
    botId: "b1",
    accountId: undefined,
    chatId: "555",
    conversationId: "conv1",
    text: "javob",
  })
  expect(addCalls[0]?.opts).toEqual({ jobId: "in-job-42" })
})

test("non-text message: answers with a fallback instead of silence", async () => {
  // Telegram delivers photo/voice/etc. under the `message` update we subscribe
  // to. These used to match no handler at all: the webhook 200'd and the
  // customer got nothing back.
  const job = {
    id: "job-77",
    data: {
      botId: "b1",
      workspaceId: "w1",
      agentId: "a1",
      chatId: "555",
      text: "",
      kind: "unsupported",
      mediaKind: "photo",
    },
  } as unknown as Job

  const res = await processTelegramInbound(job)
  expect(res).toEqual({ ok: true })

  // The attachment is recorded in the transcript so the conversation reads correctly.
  expect(saveCalls[0]).toEqual(["conv1", "user", "[photo]", { dedupeKey: "tg-in:job-77:user" }])
  expect(saveCalls[1]?.[1]).toBe("assistant")
  expect(saveCalls[1]?.[2]).toContain("matnli")

  // No AI call means no quota burn for a message the agent never read.
  expect(usageInserts).toHaveLength(0)

  // The customer still gets a reply, on the same deterministic outbound jobId.
  expect(addCalls).toHaveLength(1)
  expect((addCalls[0]?.data as { text: string }).text).toContain("matnli")
  expect(addCalls[0]?.opts).toEqual({ jobId: "in-job-77" })
})

test("defaults to the text path when kind is absent (jobs enqueued pre-upgrade)", async () => {
  const job = {
    id: "job-88",
    data: { botId: "b1", workspaceId: "w1", agentId: "a1", chatId: "555", text: "salom" },
  } as unknown as Job

  await processTelegramInbound(job)
  expect(saveCalls[0]?.[2]).toBe("salom")
  expect((addCalls[0]?.data as { text: string }).text).toBe("javob")
})

test("enabled workflow intercepts: engine job enqueued, no direct AI reply", async () => {
  enabledWorkflow = { id: "wf9" }
  const job = {
    id: "job-55",
    data: { botId: "b1", workspaceId: "w1", agentId: "a1", chatId: "555", text: "salom" },
  } as unknown as Job

  const res = await processTelegramInbound(job)
  expect(res).toEqual({ ok: true })

  // user message persisted, then the workflow engine owns reply generation
  expect(saveCalls).toHaveLength(1)
  expect(saveCalls[0]?.[1]).toBe("user")
  expect(usageInserts).toHaveLength(0) // no direct AI call → no quota burn here

  expect(addCalls).toHaveLength(1)
  expect(addCalls[0]?.name).toBe("execute")
  const run = addCalls[0]?.data as Record<string, unknown>
  expect(run.workflowId).toBe("wf9")
  expect(run.conversationId).toBe("conv1")
  expect(run.target).toEqual({ channel: "telegram", botId: "b1", chatId: "555" })
  // deterministic jobId — a retried inbound job can't start a second run
  expect(addCalls[0]?.opts).toEqual({ jobId: "wf-job-55" })
})

test("handoff conversation: transcript kept, but no auto-reply at all", async () => {
  convStatus = "handoff"
  const job = {
    id: "job-66",
    data: { botId: "b1", workspaceId: "w1", agentId: "a1", chatId: "555", text: "odam bormi?" },
  } as unknown as Job

  const res = await processTelegramInbound(job)
  expect(res).toEqual({ ok: true })

  expect(saveCalls).toHaveLength(1) // only the customer message
  expect(saveCalls[0]).toEqual(["conv1", "user", "odam bormi?", { dedupeKey: "tg-in:job-66:user" }])
  expect(addCalls).toHaveLength(0) // silence — a human owns the dialog
  expect(usageInserts).toHaveLength(0)
})

test("stall-retry delivers the PERSISTED reply, not the regenerated one", async () => {
  // Run 1 saved "birinchi javob" and crashed before the outbound enqueue.
  // Run 2 regenerates a different text (temperature > 0) — the customer must
  // still receive exactly what the transcript recorded.
  storedAssistantText = "birinchi javob"
  const job = {
    id: "job-42",
    data: { botId: "b1", workspaceId: "w1", agentId: "a1", chatId: "555", text: "salom" },
  } as unknown as Job

  await processTelegramInbound(job)
  expect((addCalls[0]?.data as { text: string }).text).toBe("birinchi javob")
})

test("personal-account message keeps its carrier all the way to the outbound job", async () => {
  // Regression: the main AI path built the outbound payload with a literal
  // `botId: d.botId` while the media and workflow branches spread the carrier.
  // For a userbot message that produced a payload with NEITHER carrier, which
  // the outbound schema rejects — so every reply from a connected personal
  // account died in the failed set instead of reaching the customer.
  // TypeScript could not catch it: a zod .refine() does not narrow the type,
  // so both fields stay `string | undefined`.
  const job = {
    id: "job-55",
    data: {
      accountId: "acc1",
      workspaceId: "w1",
      agentId: "a1",
      chatId: "555",
      text: "salom",
    },
  } as unknown as Job

  await processTelegramInbound(job)

  expect(addCalls).toHaveLength(1)
  expect(addCalls[0]?.data).toEqual({
    botId: undefined,
    accountId: "acc1",
    chatId: "555",
    conversationId: "conv1",
    text: "javob",
  })
  // And the payload must survive the schema that guards the send step.
  expect(telegramOutboundPayload.safeParse(addCalls[0]?.data).success).toBe(true)
})

const mediaJob = (id: string, over: Record<string, unknown> = {}) =>
  ({
    id,
    data: {
      botId: "b1",
      workspaceId: "w1",
      agentId: "a1",
      chatId: "555",
      text: "",
      kind: "media",
      mediaKind: "voice",
      media: { fileId: "v1", durationSec: 5 },
      languageCode: "ru",
      ...over,
    },
  }) as unknown as Job

test("voice: transcript is the customer's message — saved, answered, billed once", async () => {
  mediaResult = {
    ok: true,
    stored: "🎤 Сколько стоит доставка?",
    query: "Сколько стоит доставка?",
    languageHint: "Сколько стоит доставка?",
    usage: { inputTokens: 170, outputTokens: 12 },
  }
  await processTelegramInbound(mediaJob("job-v1"))

  expect(mediaCalls).toHaveLength(1)
  expect(saveCalls[0]).toEqual([
    "conv1",
    "user",
    "🎤 Сколько стоит доставка?",
    { dedupeKey: "tg-in:job-v1:user" },
  ])
  // Модель знает, что это расшифровка, и отвечает на языке сказанного.
  expect(replyCalls).toHaveLength(1)
  expect(replyCalls[0]?.cfg.systemPrompt).toContain("🎤")
  expect(replyCalls[0]?.cfg.systemPrompt).toContain("ОТВЕЧАЙ ТОЛЬКО ПО-РУССКИ")
  // Расшифровка входит в стоимость ответа, но сообщение по тарифу — одно.
  const assistant = saveCalls.find((c) => c[1] === "assistant")
  expect(assistant?.[3]).toMatchObject({ tokensIn: 270, tokensOut: 62 })
  expect(usageInserts).toHaveLength(1)
  expect((addCalls.at(-1)?.data as { text: string }).text).toBe("javob")
})

test("voice that can't be read: localized reason, no AI reply, no quota", async () => {
  mediaResult = { ok: false, reason: "too_long" }
  await processTelegramInbound(mediaJob("job-v2"))

  expect(saveCalls[0]?.[2]).toBe("[voice]")
  expect(replyCalls).toHaveLength(0)
  expect(usageInserts).toHaveLength(0)
  expect((addCalls[0]?.data as { text: string }).text).toContain("слишком длинное")
  expect(addCalls[0]?.opts).toEqual({ jobId: "in-job-v2" })
})

test("photo that can't be read but has a caption: the caption is answered", async () => {
  mediaResult = { ok: false, reason: "failed" }
  await processTelegramInbound(
    mediaJob("job-p1", { mediaKind: "photo", text: "Есть 44 размер?", media: { fileId: "p1" } }),
  )

  expect(saveCalls[0]?.[2]).toBe("Есть 44 размер?")
  expect(replyCalls).toHaveLength(1)
  expect(replyCalls[0]?.cfg.systemPrompt).not.toContain("📷")
  expect(usageInserts).toHaveLength(1)
})

test("handoff: the operator gets the transcript, the bot stays silent", async () => {
  convStatus = "handoff"
  mediaResult = {
    ok: true,
    stored: "🎤 Allo, qachon yetkazasiz?",
    query: "Allo, qachon yetkazasiz?",
    languageHint: "Allo, qachon yetkazasiz?",
    usage: { inputTokens: 150, outputTokens: 10 },
  }
  await processTelegramInbound(mediaJob("job-v3"))

  expect(saveCalls[0]?.[2]).toBe("🎤 Allo, qachon yetkazasiz?")
  expect(replyCalls).toHaveLength(0)
  // Ответа нет, но расшифровка — платный вызов модели: одно сообщение с квоты,
  // иначе поток голосовых в перехваченный диалог лимит бы не останавливал.
  expect(usageInserts).toEqual([
    { workspaceId: "w1", kind: "message", qty: 1, dedupeKey: "tg-in:job-v3:media" },
  ])
})

test("paused agent: saved once per job for the owner, no model and no reply", async () => {
  selectResults[0] = [
    { id: "a1", name: "Agent", systemPrompt: null, temperature: 70, status: "paused" },
  ]
  const warn = spyOn(console, "warn").mockImplementation(() => {})
  await processTelegramInbound(mediaJob("job-pause"))
  warn.mockRestore()

  // Ключ задачи: повтор после сбоя не удвоит строку в «Диалогах».
  expect(saveCalls).toEqual([["conv1", "user", "[voice]", { dedupeKey: "tg-in:job-pause:user" }]])
  expect(mediaCalls).toHaveLength(0)
  expect(replyCalls).toHaveLength(0)
  expect(addCalls).toHaveLength(0)
  expect(usageInserts).toHaveLength(0)
})

test("album: parts wait for each other — one reply and one charge for the whole album", async () => {
  // Части лежат в настоящем Redis (REDIS_URL): своя группа на каждый прогон.
  const { connection } = await import("../src/redis")
  const group = `g-${crypto.randomUUID()}`
  const key = `tg-album:b1:555:${group}`
  const part = (n: number, over: Record<string, unknown> = {}) =>
    mediaJob(`tg:b1:${n}`, {
      mediaKind: "photo",
      media: { fileId: `p${n}` },
      mediaGroupId: group,
      messageId: n,
      ...over,
    })
  mediaResult = {
    ok: true,
    stored: "📷 Синее платье",
    query: "Синее платье",
    languageHint: "Синее платье",
    usage: { inputTokens: 900, outputTokens: 10 },
  }
  try {
    // Части альбома: ни модели, ни записи, ни ответа — только отложенная задача альбома.
    await processTelegramInbound(part(1, { text: "Сколько стоит?" }))
    await processTelegramInbound(part(2))
    expect(mediaCalls).toHaveLength(0)
    expect(saveCalls).toHaveLength(0)
    const albumOpts = { jobId: `tgalb:b1:555_${group}`, delay: 2_500 }
    expect(addCalls.map((a) => [a.name, a.opts])).toEqual([
      ["album", albumOpts],
      ["album", albumOpts],
    ])

    // Задача альбома: оба фото описаны, подпись одна, ответ один, списание одно.
    const albumJob = {
      id: albumOpts.jobId,
      name: "album",
      data: addCalls[0]?.data,
    } as unknown as Job
    addCalls.length = 0
    await processTelegramInbound(albumJob)
    expect(mediaCalls).toHaveLength(2)
    expect(saveCalls[0]?.[2]).toBe("📷 Синее платье\n📷 Синее платье\nСколько стоит?")
    expect(replyCalls).toHaveLength(1)
    expect(replyCalls[0]?.cfg.systemPrompt).toContain("ОТВЕЧАЙ ТОЛЬКО ПО-РУССКИ")
    expect(usageInserts).toHaveLength(1)
    expect(addCalls).toHaveLength(1)
    expect(telegramOutboundPayload.safeParse(addCalls[0]?.data).success).toBe(true)

    // Опоздавшая часть не теряется: альбом уже забран, она идёт отдельным сообщением.
    selectCall = 0
    saveCalls.length = 0
    addCalls.length = 0
    await processTelegramInbound(part(3))
    expect(saveCalls[0]?.[2]).toBe("📷 Синее платье")
    expect(replyCalls).toHaveLength(2)
    expect(addCalls.map((a) => a.name)).toEqual(["outbound"])
  } finally {
    await connection.del(key, `${key}:taken`)
  }
})

test("агент передал диалог человеку: ответ уходит клиенту, владелец получает оповещение", async () => {
  replyHandedOff = true
  const job = {
    id: "job-h1",
    data: {
      botId: "b1",
      workspaceId: "w1",
      agentId: "a1",
      chatId: "555",
      text: "Menejer bilan gaplashsam boʻladimi?",
      contactName: "Aziz",
    },
  } as unknown as Job
  await processTelegramInbound(job)

  // Агент знает свой диалог — иначе requestHuman ему не выдаётся.
  expect(replyCalls[0]?.cfg.conversationId).toBe("conv1")
  expect(replyCalls[0]?.cfg.channel).toBe("telegram")
  expect(replyCalls[0]?.cfg.question).toBe("Menejer bilan gaplashsam boʻladimi?")
  // Реплика «передал менеджеру» доходит до клиента…
  expect(addCalls.map((c) => c.name)).toEqual(["outbound"])
  // …а владелец узнаёт сразу, как от узла «Оператору».
  expect(alertCalls).toHaveLength(1)
  expect(alertCalls[0]).toMatchObject({
    kind: "handoff",
    workspaceId: "w1",
    conversationId: "conv1",
    botId: "b1",
    contactName: "Aziz",
  })
})

test("обычный ответ без передачи владельца не будит", async () => {
  await processTelegramInbound({
    id: "job-h2",
    data: { botId: "b1", workspaceId: "w1", agentId: "a1", chatId: "555", text: "salom" },
  } as unknown as Job)
  expect(alertCalls).toHaveLength(0)
})

test("«Вернуть боту»: бот отвечает на ожидающее сообщение, не сохраняя его второй раз", async () => {
  const job = {
    id: "resume-m9",
    data: {
      botId: "b1",
      workspaceId: "w1",
      agentId: "a1",
      chatId: "555",
      text: "narxi qancha?",
      replay: true,
    },
  } as unknown as Job

  await processTelegramInbound(job)

  // Только ответ бота — строка клиента уже в транскрипте.
  expect(saveCalls).toHaveLength(1)
  expect(saveCalls[0]?.[1]).toBe("assistant")
  expect(replyCalls).toHaveLength(1)
  expect(addCalls).toHaveLength(1)
  expect(addCalls[0]?.data).toMatchObject({ chatId: "555", text: "javob" })
  expect(usageInserts).toHaveLength(1)
})

test("повтор, а диалог снова перехвачен: ни записи, ни ответа, ни оповещения", async () => {
  convStatus = "handoff"
  const job = {
    id: "resume-m10",
    data: { botId: "b1", workspaceId: "w1", agentId: "a1", chatId: "555", text: "?", replay: true },
  } as unknown as Job

  await processTelegramInbound(job)

  expect(saveCalls).toHaveLength(0)
  expect(addCalls).toHaveLength(0)
  expect(alertCalls).toHaveLength(0)
})

test("QR placard: /start qr gets a ready greeting, marks the conversation, calls no model", async () => {
  // Гость отсканировал табличку на стойке: Telegram шлёт «/start qr».
  const job = {
    id: "job-qr1",
    data: {
      botId: "b1",
      workspaceId: "w1",
      agentId: "a1",
      chatId: "555",
      text: "/start qr",
      languageCode: "ru",
    },
  } as unknown as Job

  expect(await processTelegramInbound(job)).toEqual({ ok: true })

  expect(updateSets).toEqual([{ source: "qr" }])
  expect(replyCalls).toHaveLength(0)
  expect(usageInserts).toHaveLength(0)
  expect(addCalls).toHaveLength(1)
  const text = (addCalls[0]?.data as { text: string }).text
  expect(text).toContain("жалобу")
  expect(addCalls[0]?.opts).toEqual({ jobId: "in-job-qr1" })
})

test("QR placard: a scan of an already marked conversation does not rewrite the mark", async () => {
  convSource = "qr"
  const job = {
    id: "job-qr2",
    data: { botId: "b1", workspaceId: "w1", agentId: "a1", chatId: "555", text: "/start qr" },
  } as unknown as Job
  await processTelegramInbound(job)
  expect(updateSets).toHaveLength(0)
  expect(addCalls).toHaveLength(1)
})

test("QR placard: a guest's message goes to the model with the complaint rule", async () => {
  convSource = "qr"
  const job = {
    id: "job-qr3",
    data: {
      botId: "b1",
      workspaceId: "w1",
      agentId: "a1",
      chatId: "555",
      text: "Официант нагрубил",
    },
  } as unknown as Job
  await processTelegramInbound(job)
  expect(replyCalls).toHaveLength(1)
  expect(replyCalls[0]?.cfg.systemPrompt).toContain("scanned the QR placard")
})

test("an ordinary conversation gets no QR rule", async () => {
  const job = {
    id: "job-qr4",
    data: { botId: "b1", workspaceId: "w1", agentId: "a1", chatId: "555", text: "salom" },
  } as unknown as Job
  await processTelegramInbound(job)
  expect(replyCalls[0]?.cfg.systemPrompt).not.toContain("QR placard")
})

/* ── Ограничители ответа ─────────────────────────────────────── */

const accountJob = (id: string, text = "salom") =>
  ({
    id,
    data: { accountId: "acc1", workspaceId: "w1", agentId: "a1", chatId: "555", text },
  }) as unknown as Job

const botJob = (id: string, text = "salom") =>
  ({
    id,
    data: { botId: "b1", workspaceId: "w1", agentId: "a1", chatId: "555", text },
  }) as unknown as Job

test("личный аккаунт: модель получает правило личного аккаунта, бот — нет", async () => {
  await processTelegramInbound(accountJob("job-pa-1"))
  expect(replyCalls[0]?.cfg.systemPrompt).toContain(aiActual.PERSONAL_ACCOUNT_RULE)

  replyCalls.length = 0
  selectCall = 0
  await processTelegramInbound(botJob("job-pa-2"))
  expect(replyCalls[0]?.cfg.systemPrompt).not.toContain(aiActual.PERSONAL_ACCOUNT_RULE)
})

test("личный аккаунт: на сообщение не по делу молчим — ни записи, ни списания, ни отправки", async () => {
  // Другу владельца «я помогаю только по вопросам магазина» хуже молчания.
  replyText = aiActual.NO_REPLY
  await processTelegramInbound(accountJob("job-pa-3", "ты где? жду у подъезда"))

  expect(replyCalls).toHaveLength(1)
  expect(saveCalls.filter((c) => c[1] === "assistant")).toHaveLength(0)
  expect(usageInserts).toHaveLength(0)
  expect(addCalls.filter((c) => c.name === "outbound")).toHaveLength(0)
})

test("потолок ответов на чат выбран: модель не зовём, клиенту одна нейтральная фраза", async () => {
  replyCap = { allowed: false, bucket: 490_000 }
  await processTelegramInbound(botJob("job-cap-1"))

  expect(capCalls).toEqual(["conv1"])
  expect(replyCalls).toHaveLength(0)
  expect(usageInserts).toHaveLength(0)
  const sent = addCalls.filter((c) => c.name === "outbound")
  expect(sent).toHaveLength(1)
  expect((sent[0]?.data as { text: string }).text).toContain("Оператор свяжется")
  // Англоязычный клиент тоже должен понять, что ему ответит человек.
  expect((sent[0]?.data as { text: string }).text).toContain("An operator will contact you")
  // Одна фраза на час, а не на каждое сообщение сверх потолка.
  const notice = saveCalls.find((c) => c[1] === "assistant")
  expect(notice?.[3]).toEqual({ dedupeKey: "cap:conv1:490000" })
  expect(sent[0]?.opts).toEqual({ jobId: "cap-conv1-490000" })
})

test("потолок ответов действует и на сценарий: сценарий не запускается", async () => {
  replyCap = { allowed: false, bucket: 490_000 }
  enabledWorkflow = { id: "wf1" }
  await processTelegramInbound(botJob("job-cap-2"))

  expect(addCalls.filter((c) => c.name === "execute")).toHaveLength(0)
})

test("пока потолок не выбран, ответ идёт как обычно", async () => {
  await processTelegramInbound(botJob("job-cap-3"))

  expect(capCalls).toEqual(["conv1"])
  expect(replyCalls).toHaveLength(1)
  expect((addCalls[0]?.data as { text: string }).text).toBe("javob")
})

/* ── Серия сообщений: агент ждёт, пока клиент допишет ───────── */

const PATIENT_AGENT = {
  id: "a1",
  name: "Agent",
  systemPrompt: null,
  model: null,
  temperature: 70,
  replyDelaySec: 4,
}

test("пауза включена: на сообщение не отвечаем сразу, а ставим отложенную задачу", async () => {
  selectResults[0] = [PATIENT_AGENT]
  await processTelegramInbound(botJob("job-b1", "Здравствуйте"))

  // Ни записи, ни модели, ни ответа — человек, возможно, ещё пишет.
  expect(saveCalls).toHaveLength(0)
  expect(replyCalls).toHaveLength(0)
  expect(stashCalls).toEqual([{ text: "Здравствуйте", token: "job-b1", waitMs: 4_000 }])

  expect(addCalls).toHaveLength(1)
  expect(addCalls[0]?.name).toBe("burst")
  expect((addCalls[0]?.data as { burstToken: string }).burstToken).toBe("job-b1")
  expect(addCalls[0]?.opts).toEqual({
    jobId: burstActual.burstJobId({ botId: "b1", chatId: "555" }, "job-b1"),
    delay: 4_000,
  })
})

test("отложенная задача не последнего сообщения молча уходит", async () => {
  selectResults[0] = [PATIENT_AGENT]
  burstParts = null
  const job = {
    id: "tgbur:b1:555_job-b1",
    name: "burst",
    data: { ...(botJob("x", "Здравствуйте").data as object), burstToken: "job-b1" },
  } as unknown as Job
  await processTelegramInbound(job)

  expect(saveCalls).toHaveLength(0)
  expect(replyCalls).toHaveLength(0)
  expect(addCalls).toHaveLength(0)
})

test("отложенная задача последнего сообщения отвечает один раз на всю серию", async () => {
  selectResults[0] = [PATIENT_AGENT]
  const base = botJob("x").data as Record<string, unknown>
  burstParts = [
    { ...base, text: "Здравствуйте" },
    { ...base, text: "сколько стоит доставка?" },
  ]
  const job = {
    id: "tgbur:b1:555_job-b2",
    name: "burst",
    data: { ...base, text: "сколько стоит доставка?", burstToken: "job-b2" },
  } as unknown as Job
  await processTelegramInbound(job)

  // Один вопрос в переписке, одно обращение к модели, одно списание, один ответ.
  expect(saveCalls.filter((c) => c[1] === "user")).toHaveLength(1)
  expect(saveCalls[0]?.[2]).toBe("Здравствуйте\nсколько стоит доставка?")
  expect(replyCalls).toHaveLength(1)
  expect(replyCalls[0]?.cfg.question).toBe("Здравствуйте\nсколько стоит доставка?")
  expect(usageInserts).toHaveLength(1)
  expect(addCalls.filter((c) => c.name === "outbound")).toHaveLength(1)
  // Сама серия повторно не откладывается.
  expect(stashCalls).toHaveLength(0)
})

test("пауза выключена — отвечаем сразу, как раньше", async () => {
  selectResults[0] = [{ ...PATIENT_AGENT, replyDelaySec: 0 }]
  await processTelegramInbound(botJob("job-b3"))

  expect(stashCalls).toHaveLength(0)
  expect(replyCalls).toHaveLength(1)
  expect(addCalls.filter((c) => c.name === "burst")).toHaveLength(0)
})

test("команда, голосовое и чат, который ведёт сам владелец, не откладываются", async () => {
  // У команды мгновенный готовый ответ; голосовое — отдельное законченное
  // сообщение; а при перехвате владельцем отвечать вообще некому.
  selectResults[0] = [PATIENT_AGENT]
  await processTelegramInbound(botJob("job-b4", "/start"))
  expect(stashCalls).toHaveLength(0)

  selectCall = 0
  selectResults[0] = [PATIENT_AGENT]
  mediaResult = {
    ok: true,
    stored: "🎤 сколько стоит?",
    query: "сколько стоит?",
    languageHint: "сколько стоит?",
    usage: { inputTokens: 10, outputTokens: 5 },
  }
  await processTelegramInbound(mediaJob("job-b5"))
  expect(stashCalls).toHaveLength(0)

  selectCall = 0
  selectResults[0] = [PATIENT_AGENT]
  await processTelegramInbound({
    id: "job-b6",
    data: { ...(accountJob("x").data as object), holdActive: true },
  } as unknown as Job)
  expect(stashCalls).toHaveLength(0)
  expect(addCalls.filter((c) => c.name === "burst")).toHaveLength(0)
})

test("агент на паузе: сообщение сохраняется сразу, ждать нечего", async () => {
  selectResults[0] = [{ ...PATIENT_AGENT, status: "paused" }]
  await processTelegramInbound(botJob("job-b7"))

  expect(stashCalls).toHaveLength(0)
  expect(saveCalls.filter((c) => c[1] === "user")).toHaveLength(1)
})

test("владелец начал отвечать сам, пока агент ждал: серия сохраняется, агент молчит", async () => {
  // Пауза — это окно, в которое владелец успевает написать клиенту руками.
  // Два ответа на один вопрос — человеческий и машинный — хуже, чем один.
  selectResults[0] = [PATIENT_AGENT]
  const base = accountJob("x").data as Record<string, unknown>
  burstParts = [{ ...base, text: "сколько стоит доставка?" }]
  chatHeld = true
  await processTelegramInbound({
    id: "tgbur:acc1:555_job-b8",
    name: "burst",
    data: { ...base, text: "сколько стоит доставка?", burstToken: "job-b8" },
  } as unknown as Job)

  expect(saveCalls.filter((c) => c[1] === "user")).toHaveLength(1)
  expect(replyCalls).toHaveLength(0)
  expect(addCalls.filter((c) => c.name === "outbound")).toHaveLength(0)
})

/* ── Заказ из чата ───────────────────────────────────────────── */

test("агент сохранил заказ: клиент получает ответ, владелец — карточку заказа", async () => {
  replyOrderId = "order-77"
  await processTelegramInbound(botJob("job-o1", "хочу 2 платья, тел +998901234567"))

  expect(addCalls.filter((c) => c.name === "outbound")).toHaveLength(1)
  expect(orderAlertCalls).toEqual([
    {
      workspaceId: "w1",
      orderId: "order-77",
      conversationId: "conv1",
      botId: "b1",
      senderChatId: "555",
    },
  ])
  // Заказ — не передача человеку: «диалог ждёт вас» владельцу не шлём.
  expect(alertCalls).toHaveLength(0)
})

test("обычный ответ карточку заказа не шлёт", async () => {
  await processTelegramInbound(botJob("job-o2"))
  expect(orderAlertCalls).toHaveLength(0)
})
