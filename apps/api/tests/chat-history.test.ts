import { describe, expect, test } from "bun:test"
import {
  CHAT_HISTORY_CHARS,
  CHAT_HISTORY_MESSAGES,
  CHAT_MESSAGE_CHARS,
  fitHistory,
  recentMessages,
} from "../src/lib/chat-history"

/**
 * История песочницы идёт в модель в тех же рамках, что у виджета. Раньше
 * POST /chat принимал от клиента переписку любого размера и отправлял её в
 * модель целиком, списывая с квоты одно сообщение за запрос.
 */

const msg = (role: "user" | "assistant", text: string, id = crypto.randomUUID()) => ({
  id,
  role,
  parts: [{ type: "text", text }],
})

const textOf = (m: { parts: Array<{ type: string; text?: unknown }> }) =>
  m.parts.map((p) => (typeof p.text === "string" ? p.text : "")).join("")

describe("recentMessages", () => {
  test("берёт только последние сообщения", () => {
    const all = Array.from({ length: 100 }, (_, i) => i)
    expect(recentMessages(all)).toEqual(all.slice(-CHAT_HISTORY_MESSAGES))
  })
})

describe("fitHistory", () => {
  test("короткая переписка проходит как есть", () => {
    const history = [
      msg("user", "Salom"),
      msg("assistant", "Assalomu alaykum!"),
      msg("user", "Narx?"),
    ]
    expect(fitHistory(history)).toEqual(history)
  })

  test("свежая реплика подрезается до потолка, как в виджете", () => {
    const fitted = fitHistory([msg("user", "x".repeat(CHAT_MESSAGE_CHARS * 5))])
    expect(fitted).not.toBeNull()
    expect(textOf(fitted?.[0] ?? { parts: [] })).toHaveLength(CHAT_MESSAGE_CHARS)
  })

  test("раздутая история укладывается в бюджет за счёт старых сообщений", () => {
    const history = [
      ...Array.from({ length: 18 }, (_, i) =>
        msg(i % 2 ? "assistant" : "user", `${i}:${"y".repeat(5_000)}`),
      ),
      msg("assistant", "последний ответ"),
      msg("user", "свежий вопрос"),
    ]
    const fitted = fitHistory(history) ?? []
    expect(JSON.stringify(fitted).length).toBeLessThanOrEqual(CHAT_HISTORY_CHARS + 2)
    // Свежий вопрос и ближайший контекст на месте.
    expect(textOf(fitted[fitted.length - 1])).toBe("свежий вопрос")
    expect(fitted.length).toBeLessThan(history.length)
  })

  test("история не начинается с ответа агента", () => {
    const history = [
      msg("user", "z".repeat(CHAT_HISTORY_CHARS - 50)),
      msg("assistant", "ответ"),
      msg("user", "вопрос"),
    ]
    const fitted = fitHistory(history) ?? []
    expect(fitted[0].role).toBe("user")
    expect(textOf(fitted[0])).toBe("вопрос")
  })

  test("огромное вложение в свежей реплике — отказ, а не модель за наш счёт", () => {
    const huge = {
      id: "m1",
      role: "user",
      parts: [
        {
          type: "file",
          mediaType: "image/png",
          url: `data:image/png;base64,${"A".repeat(50_000)}`,
        },
      ],
    }
    expect(fitHistory([huge])).toBeNull()
  })

  test("пустая история не падает", () => {
    expect(fitHistory([])).toEqual([])
  })
})
