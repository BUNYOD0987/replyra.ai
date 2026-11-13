import { afterAll, beforeEach, expect, test } from "bun:test"
import type { TelegramInboundPayload } from "@replyra/queues"

const { connection } = await import("../src/redis")
const { MAX_BURST_WAIT_MS, burstJobId, mergeBurst, stashBurstMessage, takeBurst } = await import(
  "../src/services/telegram-burst"
)

/**
 * Серия сообщений → один вопрос.
 *
 * Люди пишут частями: «Здравствуйте», «сколько стоит», «доставка есть?». Раньше
 * на каждую часть уходил свой ответ и своё списание с тарифа, причём первый
 * ответ — на голое приветствие. Теперь части копятся, и отвечает одна
 * отложенная задача — та, что принадлежит последнему сообщению серии.
 */
const msg = (text: string, over: Partial<TelegramInboundPayload> = {}): TelegramInboundPayload => ({
  botId: "burst-test-bot",
  workspaceId: "w1",
  agentId: "a1",
  chatId: "555",
  text,
  kind: "text",
  ...over,
})

const WAIT = 4_000
const T0 = 1_800_000_000_000

async function wipe() {
  const keys = await connection.keys("tg-burst*burst-test*")
  if (keys.length > 0) await connection.del(...keys)
}
beforeEach(wipe)
afterAll(async () => {
  await wipe()
  await connection.quit()
})

test("отвечает задача последнего сообщения: ранняя уходит ни с чем, поздняя забирает всю серию", async () => {
  await stashBurstMessage(msg("Здравствуйте"), "burst-test-j1", WAIT, T0)
  await stashBurstMessage(msg("сколько стоит доставка?"), "burst-test-j2", WAIT, T0 + 1_500)

  expect(await takeBurst(msg("Здравствуйте"), "burst-test-j1")).toBeNull()

  const parts = await takeBurst(msg("сколько стоит доставка?"), "burst-test-j2")
  expect(parts?.map((p) => p.text)).toEqual(["Здравствуйте", "сколько стоит доставка?"])
})

test("повтор задачи после сбоя получает ту же серию, а не пустоту", async () => {
  await stashBurstMessage(msg("привет"), "burst-test-j1", WAIT, T0)
  await stashBurstMessage(msg("есть XL?"), "burst-test-j2", WAIT, T0 + 800)

  const first = await takeBurst(msg("есть XL?"), "burst-test-j2")
  const retry = await takeBurst(msg("есть XL?"), "burst-test-j2")
  expect(retry?.map((p) => p.text)).toEqual(["привет", "есть XL?"])
  expect(retry).toEqual(first)
})

test("повтор входящей задачи не удваивает сообщение в серии", async () => {
  // BullMQ может доставить ту же входящую задачу дважды — до того, как она
  // успела поставить отложенную. Клиент написал один раз — один раз и читаем.
  await stashBurstMessage(msg("сколько стоит?"), "burst-test-j1", WAIT, T0)
  await stashBurstMessage(msg("сколько стоит?"), "burst-test-j1", WAIT, T0 + 50)

  const parts = await takeBurst(msg("сколько стоит?"), "burst-test-j1")
  expect(parts?.map((p) => p.text)).toEqual(["сколько стоит?"])
})

test("одинаковый текст дважды от клиента — это два сообщения, оба остаются", async () => {
  await stashBurstMessage(msg("?"), "burst-test-j1", WAIT, T0)
  await stashBurstMessage(msg("?"), "burst-test-j2", WAIT, T0 + 900)

  const parts = await takeBurst(msg("?"), "burst-test-j2")
  expect(parts?.map((p) => p.text)).toEqual(["?", "?"])
})

test("после ответа новая серия начинается с чистого листа", async () => {
  await stashBurstMessage(msg("первый вопрос"), "burst-test-j1", WAIT, T0)
  await takeBurst(msg("первый вопрос"), "burst-test-j1")

  await stashBurstMessage(msg("второй вопрос"), "burst-test-j2", WAIT, T0 + 60_000)
  const parts = await takeBurst(msg("второй вопрос"), "burst-test-j2")
  expect(parts?.map((p) => p.text)).toEqual(["второй вопрос"])
})

test("серии разных чатов и разных носителей не смешиваются", async () => {
  await stashBurstMessage(msg("из первого чата"), "burst-test-j1", WAIT, T0)
  await stashBurstMessage(msg("из второго чата", { chatId: "777" }), "burst-test-j2", WAIT, T0)
  await stashBurstMessage(
    msg("в личный аккаунт", { botId: undefined, accountId: "burst-test-acc" }),
    "burst-test-j3",
    WAIT,
    T0,
  )

  expect((await takeBurst(msg("из первого чата"), "burst-test-j1"))?.map((p) => p.text)).toEqual([
    "из первого чата",
  ])
  expect(
    (await takeBurst(msg("", { chatId: "777" }), "burst-test-j2"))?.map((p) => p.text),
  ).toEqual(["из второго чата"])
  expect(
    (
      await takeBurst(msg("", { botId: undefined, accountId: "burst-test-acc" }), "burst-test-j3")
    )?.map((p) => p.text),
  ).toEqual(["в личный аккаунт"])
})

test("каждое новое сообщение ждёт полную паузу, но не дольше предела от начала серии", async () => {
  // Без предела человек, который пишет без остановки, не получил бы ответа
  // никогда.
  const first = await stashBurstMessage(msg("1"), "burst-test-j1", WAIT, T0)
  expect(first.delayMs).toBe(WAIT)

  const second = await stashBurstMessage(msg("2"), "burst-test-j2", WAIT, T0 + 3_000)
  expect(second.delayMs).toBe(WAIT)

  const nearCap = await stashBurstMessage(
    msg("3"),
    "burst-test-j3",
    WAIT,
    T0 + MAX_BURST_WAIT_MS - 1_000,
  )
  expect(nearCap.delayMs).toBe(1_000)

  const pastCap = await stashBurstMessage(
    msg("4"),
    "burst-test-j4",
    WAIT,
    T0 + MAX_BURST_WAIT_MS + 5_000,
  )
  expect(pastCap.delayMs).toBe(0)
})

test("склейка: тексты по порядку с новой строки, данные человека — из последнего сообщения", () => {
  const merged = mergeBurst([
    msg("Здравствуйте", { contactName: "Aziz" }),
    msg("сколько стоит доставка?", {
      contactName: "Aziz",
      username: "aziz_uz",
      languageCode: "ru",
    }),
  ])
  expect(merged.text).toBe("Здравствуйте\nсколько стоит доставка?")
  expect(merged.kind).toBe("text")
  expect(merged.username).toBe("aziz_uz")
  expect(merged.languageCode).toBe("ru")
})

test("серия из одного сообщения — то же самое сообщение, без изменений", () => {
  const only = msg("сколько стоит?", { contactName: "Aziz" })
  expect(mergeBurst([only])).toEqual(only)
})

test("id отложенной задачи: три сегмента, двоеточия из исходного id убраны", () => {
  // BullMQ принимает свой id только из трёх сегментов через «:».
  const id = burstJobId(msg("x"), "tga:acc1:42")
  expect(id.split(":")).toHaveLength(3)
  expect(id).toContain("burst-test-bot")
})
