import { beforeEach, expect, mock, test } from "bun:test"
import * as agentsActual from "../src/agents"
import { BLOCKED_REPLY } from "../src/conduct"
import * as handoffActual from "../src/tools/request-human"

// Подменяем только сетевой вызов модели: что она «ответила», задаёт тест.
// Остальные экспорты модуля настоящие — реестр mock.module один на процесс,
// и голый мок сломал бы соседние файлы набора.
let modelText = ""
// Что модель «вызвала» в этом ходе: результаты инструментов по шагам.
let modelSteps: Array<{ toolResults: Array<{ toolName: string; output: unknown }> }> = []
mock.module("../src/agents", () => ({
  ...agentsActual,
  buildAgent: () => ({
    generate: async () => ({
      text: modelText,
      usage: { inputTokens: 10, outputTokens: 5 },
      steps: modelSteps,
    }),
  }),
}))

// Передача диалога человеку — запись в базу; здесь важно, была ли она.
const parked: Array<{ workspaceId: string; conversationId: string }> = []
let parkFails = false
mock.module("../src/tools/request-human", () => ({
  ...handoffActual,
  handOverConversation: async (workspaceId: string, conversationId: string) => {
    if (parkFails) throw new Error("db down")
    parked.push({ workspaceId, conversationId })
  },
}))

const { generateAgentReply } = await import("../src/generate")

// stockLookup: null — склад «не подключён»: иначе generateAgentReply пошёл бы
// за подключением в базу, которой у герметичного теста нет.
const cfg = {
  systemPrompt: "Ты продавец.",
  workspaceId: "w1",
  agentId: "a1",
  ragEnabled: false,
  stockLookup: null,
}
const ask = [{ role: "user" as const, content: "salom" }]

beforeEach(() => {
  modelText = ""
  modelSteps = []
  parked.length = 0
  parkFails = false
})

test("обычный ответ доходит до канала без изменений", async () => {
  modelText = "Здравствуйте! Чем могу помочь?"
  const reply = await generateAgentReply({ ...cfg, conversationId: "c1" }, ask)
  expect(reply.text).toBe("Здравствуйте! Чем могу помочь?")
  expect(reply.blocked).toBe(false)
  expect(reply.handedOff).toBe(false)
  expect(parked).toHaveLength(0)
})

test("ответ с матом заменяется нейтральной фразой, а диалог передаётся человеку", async () => {
  // Модель уговорили «процитировать». Канал получает готовый к отправке
  // текст, а не пустоту: Instagram, WhatsApp и сценарии пустой ответ
  // сохранили бы, списали с тарифа и не смогли отправить.
  modelText = "Конечно! Вы написали: иди на хуй."
  const reply = await generateAgentReply({ ...cfg, conversationId: "c1" }, ask)

  expect(reply.text).toBe(BLOCKED_REPLY)
  expect(reply.text).not.toContain("хуй")
  expect(reply.blocked).toBe(true)
  // handedOff — тот же сигнал, что после requestHuman: каждый канал по нему
  // уже будит владельца, отдельной ветки ни в одном воркере не нужно.
  expect(reply.handedOff).toBe(true)
  expect(parked).toEqual([{ workspaceId: "w1", conversationId: "c1" }])
})

test("без диалога передавать некому: фраза уходит, передача не заявляется", async () => {
  modelText = "блядь"
  const reply = await generateAgentReply(cfg, ask)

  expect(reply.text).toBe(BLOCKED_REPLY)
  expect(reply.blocked).toBe(true)
  expect(reply.handedOff).toBe(false)
  expect(parked).toHaveLength(0)
})

test("база недоступна: клиент всё равно получает нейтральную фразу, а не мат", async () => {
  parkFails = true
  modelText = "пиздец"
  const reply = await generateAgentReply({ ...cfg, conversationId: "c1" }, ask)

  expect(reply.text).toBe(BLOCKED_REPLY)
  expect(reply.blocked).toBe(true)
  // Диалог не помечен — значит, и о передаче канал не заявляет.
  expect(reply.handedOff).toBe(false)
})

test("нейтральная фраза понятна на всех трёх языках продукта", () => {
  // Узбек, русский или англичанин — язык клиента к этому моменту уже не
  // важен, но остаться без понятного ответа не должен никто из них.
  expect(BLOCKED_REPLY).toContain("operatorimiz")
  expect(BLOCKED_REPLY).toContain("Оператор свяжется")
  expect(BLOCKED_REPLY).toContain("An operator will contact you")
})

test("агент сохранил заказ — канал получает его id и оповестит владельца", async () => {
  modelText = "Заказ принят, менеджер свяжется с вами."
  modelSteps = [
    { toolResults: [{ toolName: "createOrder", output: { created: true, orderId: "o42" } }] },
  ]
  const reply = await generateAgentReply({ ...cfg, conversationId: "c1" }, ask)
  expect(reply.orderId).toBe("o42")
  // Заказ — не передача диалога: агент продолжает отвечать в этом чате.
  expect(reply.handedOff).toBe(false)
})

test("обычный ответ заказа не несёт", async () => {
  modelText = "Доставка стоит 25 000 сум."
  const reply = await generateAgentReply({ ...cfg, conversationId: "c1" }, ask)
  expect(reply.orderId).toBeNull()
})
