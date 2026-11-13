import { beforeEach, expect, mock, spyOn, test } from "bun:test"
import * as aiActual from "@replyra/ai"
import * as schema from "@replyra/db/schema"
import * as queuesActual from "@replyra/queues"
import { instagramOutboundPayload } from "@replyra/queues"
import type { Job } from "bullmq"

// Последовательные select: 1-й — агент, 2-й — готовый источник знаний.
const selectResults: unknown[][] = []
let selectCall = 0
const usageInserts: Record<string, unknown>[] = []
mock.module("@replyra/db", () => ({
  db: {
    select: () => ({
      from: () => ({ where: () => ({ limit: async () => selectResults[selectCall++] ?? [] }) }),
    }),
    insert: () => ({
      values: (v: Record<string, unknown>) => ({
        onConflictDoNothing: async () => {
          usageInserts.push(v)
        },
      }),
    }),
  },
  schema,
}))

let banned = false
let withinQuota = true
mock.module("../src/services/workspace-ban", () => ({ isOwnerBanned: async () => banned }))
mock.module("../src/services/quota", () => ({
  isWithinQuota: async () => withinQuota,
  getWorkspaceModel: async () => "google/gemini-3-flash",
}))

const saveCalls: unknown[][] = []
let convStatus = "active"
let history: Array<{ role: string; content: string }> = []
mock.module("../src/services/instagram-conversation", () => ({
  loadInstagramConversation: async () => ({ id: "conv1", status: convStatus, contactName: null }),
  loadHistory: async () => history,
  saveInstagramMessage: async (...args: unknown[]) => {
    saveCalls.push(args)
    return { inserted: true, text: args[2] }
  },
}))

const leadTexts: string[] = []
const leadNames: unknown[] = []
mock.module("../src/services/crm-sync", () => ({
  syncLeadIfNew: async (conv: { contactName?: string }, text: string) => {
    leadNames.push(conv.contactName)
    leadTexts.push(text)
  },
}))
mock.module("../src/services/workflows", () => ({ getEnabledWorkflow: async () => null }))

// Имя собеседника подтягивается до CRM — лид создаётся уже с именем.
mock.module("../src/services/instagram-profile", () => ({
  fillInstagramContact: async (conv: object) => ({ ...conv, contactName: "Dilnoza" }),
}))

const replyCalls: Array<{ systemPrompt: string }> = []
mock.module("@replyra/ai", () => ({
  ...aiActual,
  buildKnowledgeContext: async () => "KNOWLEDGE",
  generateAgentReply: async (cfg: { systemPrompt: string }) => {
    replyCalls.push(cfg)
    return { text: "javob", usage: { inputTokens: 100, outputTokens: 50 }, orderId: replyOrderId }
  },
}))

// Карточка заказа владельцу: сама отправка проверяется в сервисе, здесь — зовут ли её.
let replyOrderId: string | null = null
const orderAlertCalls: Array<Record<string, unknown>> = []
const alertsActual = await import("../src/services/owner-alerts")
mock.module("../src/services/owner-alerts", () => ({
  ...alertsActual,
  alertOwnerAboutOrder: async (args: Record<string, unknown>) => {
    orderAlertCalls.push(args)
    return true
  },
}))

// Скачивание и модель проверяются в instagram-media.test.ts; здесь — что воркер делает с результатом.
type MediaResult = Awaited<
  ReturnType<typeof import("../src/services/instagram-media").instagramMediaToText>
>
let mediaResult: MediaResult = { ok: false, reason: "failed" }
const mediaCalls: unknown[] = []
mock.module("../src/services/instagram-media", () => ({
  instagramMediaToText: async (d: unknown) => {
    mediaCalls.push(d)
    return mediaResult
  },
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

const { processInstagramInbound } = await import("../src/workers/instagram-inbound.worker")

const job = (id: string, over: Record<string, unknown> = {}) =>
  ({
    id,
    data: {
      accountId: "acc1",
      workspaceId: "w1",
      agentId: "a1",
      senderId: "igsid-1",
      text: "",
      ...over,
    },
  }) as unknown as Job

beforeEach(() => {
  selectCall = 0
  selectResults.length = 0
  selectResults.push(
    [
      {
        id: "a1",
        name: "Agent",
        systemPrompt: null,
        language: "ru",
        temperature: 70,
        status: "active",
      },
    ],
    [{ id: "kb1" }],
  )
  banned = false
  withinQuota = true
  convStatus = "active"
  history = []
  saveCalls.length = 0
  usageInserts.length = 0
  replyCalls.length = 0
  mediaCalls.length = 0
  addCalls.length = 0
  leadTexts.length = 0
  leadNames.length = 0
  mediaResult = { ok: false, reason: "failed" }
})

test("text DM: answered as before, no media step, lead gets the contact's name", async () => {
  await processInstagramInbound(job("j1", { text: "Narxi qancha?" }))
  expect(mediaCalls).toHaveLength(0)
  expect(saveCalls[0]).toEqual(["conv1", "user", "Narxi qancha?", { dedupeKey: "ig-in:j1:user" }])
  expect(replyCalls[0]?.systemPrompt).not.toContain("[sticker]")
  expect(leadNames).toEqual(["Dilnoza"])
  expect(instagramOutboundPayload.safeParse(addCalls[0]?.data).success).toBe(true)
})

test("voice: the transcript is the customer's message — saved, answered, billed once", async () => {
  mediaResult = {
    ok: true,
    stored: "🎤 Доставка есть?",
    query: "Доставка есть?",
    languageHint: "Доставка есть?",
    usage: { inputTokens: 170, outputTokens: 12 },
  }
  await processInstagramInbound(
    job("j2", { attachment: { kind: "voice", url: "https://x.fbsbx.com/a" } }),
  )

  expect(saveCalls[0]?.[2]).toBe("🎤 Доставка есть?")
  expect(leadTexts).toEqual(["🎤 Доставка есть?"])
  expect(replyCalls[0]?.systemPrompt).toContain("🎤")
  expect(replyCalls[0]?.systemPrompt).toContain("ОТВЕЧАЙ ТОЛЬКО ПО-РУССКИ")
  const assistant = saveCalls.find((c) => c[1] === "assistant")
  expect(assistant?.[3]).toMatchObject({ tokensIn: 270, tokensOut: 62 })
  expect(usageInserts).toHaveLength(1)
  expect((addCalls[0]?.data as { text: string }).text).toBe("javob")
})

test("sticker: the agent answers by meaning — no language forced by the mark", async () => {
  mediaResult = {
    ok: true,
    stored: "[sticker]",
    query: "",
    languageHint: "",
    usage: { inputTokens: 0, outputTokens: 0 },
  }
  await processInstagramInbound(job("j3", { attachment: { kind: "sticker" } }))

  expect(saveCalls[0]?.[2]).toBe("[sticker]")
  expect(replyCalls).toHaveLength(1)
  expect(replyCalls[0]?.systemPrompt).toContain("never mention stickers")
  // «[sticker]» латиницей не должен превращаться в «отвечай по-английски».
  expect(replyCalls[0]?.systemPrompt).not.toContain("ENGLISH")
  expect(usageInserts).toHaveLength(1)
})

test("attachment that can't be read: localized reason in the agent's language, no AI, no quota", async () => {
  mediaResult = { ok: false, reason: "too_large" }
  await processInstagramInbound(
    job("j4", { attachment: { kind: "video", url: "https://x.fbsbx.com/v" } }),
  )

  expect(saveCalls[0]?.[2]).toBe("[video]")
  expect(replyCalls).toHaveLength(0)
  expect(usageInserts).toHaveLength(0)
  expect((addCalls[0]?.data as { text: string }).text).toContain("слишком большой")
  expect(addCalls[0]?.opts).toEqual({ jobId: "in-j4" })
})

test("handoff: the operator sees the transcript, the bot stays silent", async () => {
  convStatus = "handoff"
  mediaResult = {
    ok: true,
    stored: "📷 Qizil sumka",
    query: "Qizil sumka",
    languageHint: "Qizil sumka",
    usage: { inputTokens: 900, outputTokens: 5 },
  }
  await processInstagramInbound(
    job("j5", { attachment: { kind: "photo", url: "https://x.fbsbx.com/p" } }),
  )
  expect(saveCalls[0]?.[2]).toBe("📷 Qizil sumka")
  expect(replyCalls).toHaveLength(0)
  expect(addCalls).toHaveLength(0)
  // Описание делала платная модель — одно сообщение с квоты, раз ответа не будет.
  expect(usageInserts).toEqual([
    { workspaceId: "w1", kind: "message", qty: 1, dedupeKey: "ig-in:j5:media" },
  ])

  // Стикер модель не зовёт — и в перехваченном диалоге он бесплатен.
  usageInserts.length = 0
  selectCall = 0
  mediaResult = {
    ok: true,
    stored: "[sticker]",
    query: "",
    languageHint: "",
    usage: { inputTokens: 0, outputTokens: 0 },
  }
  await processInstagramInbound(job("j5s", { attachment: { kind: "sticker" } }))
  expect(usageInserts).toHaveLength(0)
})

test("banned owner or exhausted quota: the model is never called for the attachment", async () => {
  withinQuota = false
  await processInstagramInbound(
    job("j6", { attachment: { kind: "voice", url: "https://x.fbsbx.com/a" } }),
  )
  expect(mediaCalls).toHaveLength(0)
  expect(saveCalls[0]?.[2]).toBe("[voice]")
  expect(replyCalls).toHaveLength(0)

  withinQuota = true
  banned = true
  saveCalls.length = 0
  selectCall = 0
  await processInstagramInbound(
    job("j7", { attachment: { kind: "photo", url: "https://x.fbsbx.com/p" } }),
  )
  expect(mediaCalls).toHaveLength(0)
  expect(saveCalls[0]?.[2]).toBe("[photo]")
  expect(addCalls).toHaveLength(0)
})

test("story reply: marked for the operator, answered in the customer's language", async () => {
  mediaResult = {
    ok: true,
    stored: "↩️ [story reply] Bu qancha turadi?",
    query: "Bu qancha turadi?",
    languageHint: "Bu qancha turadi?",
    usage: { inputTokens: 0, outputTokens: 0 },
  }
  await processInstagramInbound(job("j8", { text: "Bu qancha turadi?", storyReply: true }))
  expect(saveCalls[0]?.[2]).toBe("↩️ [story reply] Bu qancha turadi?")
  expect(replyCalls[0]?.systemPrompt).toContain("story reply")
})

test("no words from the customer: reply language from their earlier messages, else the agent's", async () => {
  const sticker = {
    ok: true as const,
    stored: "[sticker]",
    query: "",
    languageHint: "",
    usage: { inputTokens: 0, outputTokens: 0 },
  }
  mediaResult = sticker
  // Первое сообщение — стикер: языка клиента ещё нет, берём язык агента (ru).
  history = [{ role: "user", content: "[sticker]" }]
  await processInstagramInbound(job("j9", { attachment: { kind: "sticker" } }))
  expect(replyCalls[0]?.systemPrompt).toContain("ОТВЕЧАЙ ТОЛЬКО ПО-РУССКИ")

  // Раньше писал по-узбекски, потом переслал рилс с подписью — отвечаем по-узбекски.
  selectCall = 0
  mediaResult = {
    ...sticker,
    stored: "🔗 [reel] New autumn collection",
    query: "New autumn collection",
  }
  history = [
    { role: "user", content: "Yetkazib berish bormi?" },
    { role: "assistant", content: "Ha, bor." },
    { role: "user", content: "📷 A red bag with a price tag" },
    { role: "user", content: "🔗 [reel] New autumn collection" },
  ]
  await processInstagramInbound(job("j10", { attachment: { kind: "reel" } }))
  expect(replyCalls[1]?.systemPrompt).toContain("FAQAT O‘ZBEK TILIDA")
  expect(replyCalls[1]?.systemPrompt).not.toContain("ENGLISH")
})

test("photo without words: reply in the customer's earlier language, not the description's", async () => {
  // Агент русский, описание фото — по-русски, а клиент до этого писал по-узбекски.
  mediaResult = {
    ok: true,
    stored: "📷 Красная сумка, цена 320 000 сум.",
    query: "Красная сумка, цена 320 000 сум.",
    languageHint: "",
    usage: { inputTokens: 900, outputTokens: 15 },
  }
  history = [
    { role: "user", content: "Yetkazib berish bormi?" },
    { role: "assistant", content: "Ha, bor." },
    { role: "user", content: "📷 Красная сумка, цена 320 000 сум." },
  ]
  await processInstagramInbound(
    job("j13", { attachment: { kind: "photo", url: "https://x.fbsbx.com/p" } }),
  )
  expect(replyCalls[0]?.systemPrompt).toContain("FAQAT O‘ZBEK TILIDA")
  expect(replyCalls[0]?.systemPrompt).not.toContain("ОТВЕЧАЙ ТОЛЬКО ПО-РУССКИ")

  // Не прочиталось — причина тоже на языке клиента, а не агента.
  selectCall = 0
  addCalls.length = 0
  mediaResult = { ok: false, reason: "too_large" }
  await processInstagramInbound(
    job("j14", { attachment: { kind: "video", url: "https://x.fbsbx.com/v" } }),
  )
  expect((addCalls[0]?.data as { text: string }).text).toContain("Fayl juda katta")
})

test("paused agent: the DM lands in the transcript, but no model, no reply, no quota", async () => {
  ;(selectResults[0]?.[0] as { status: string }).status = "paused"
  const warn = spyOn(console, "warn").mockImplementation(() => {})
  await processInstagramInbound(job("j11", { text: "Assalomu alaykum, yetkazib berish bormi?" }))
  expect(saveCalls).toEqual([
    ["conv1", "user", "Assalomu alaykum, yetkazib berish bormi?", { dedupeKey: "ig-in:j11:user" }],
  ])

  // Вложение на паузе модели не отдаём — владелец видит метку.
  saveCalls.length = 0
  selectCall = 0
  await processInstagramInbound(
    job("j12", { attachment: { kind: "photo", url: "https://x.fbsbx.com/p" } }),
  )
  warn.mockRestore()
  expect(saveCalls[0]?.[2]).toBe("[photo]")
  expect(mediaCalls).toHaveLength(0)
  expect(replyCalls).toHaveLength(0)
  expect(addCalls).toHaveLength(0)
  expect(usageInserts).toHaveLength(0)
})

test("агент сохранил заказ: владельцу уходит карточка заказа", async () => {
  replyOrderId = "order-9"
  orderAlertCalls.length = 0
  try {
    await processInstagramInbound(job("j-order", { text: "2 ta ko'ylak kerak, tel +998901234567" }))
    expect(orderAlertCalls).toHaveLength(1)
    expect(orderAlertCalls[0]).toMatchObject({
      workspaceId: "w1",
      orderId: "order-9",
      conversationId: "conv1",
    })
  } finally {
    replyOrderId = null
  }
})
