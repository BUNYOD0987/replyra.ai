import { expect, test } from "bun:test"
import { telegramHoldKey } from "../src/telegram-hold"

/**
 * Отметка «владелец сам ведёт этот чат»: пока она стоит, агент молчит.
 *
 * Ставят её двое (API — для бизнес-чатов, userbot — для личного аккаунта), а
 * читают трое: к ним добавился воркер, который перед ответом на серию
 * сообщений проверяет, не начал ли владелец отвечать сам за время паузы.
 * Формат ключа — общий для всех, и он же лежит в Redis на проде: менять его
 * нельзя, иначе действующие отметки перестанут читаться.
 */
test("личный аккаунт: ключ по аккаунту и чату", () => {
  expect(telegramHoldKey({ accountId: "acc1", chatId: "555" })).toBe("tg:hold:acc1:555")
})

test("бизнес-чат: ключ по подключению, а не по боту", () => {
  expect(telegramHoldKey({ botId: "b1", businessConnectionId: "conn9", chatId: "555" })).toBe(
    "tg:hold:biz:conn9:555",
  )
})

test("обычный бот: перехвата по набору текста нет — ключа нет", () => {
  expect(telegramHoldKey({ botId: "b1", chatId: "555" })).toBeNull()
})
