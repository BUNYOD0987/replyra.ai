import { describe, expect, test } from "bun:test"
import { catchUpSince } from "../src/services/telegram-userbot"

/**
 * Докат пропущенного у личного аккаунта Telegram.
 *
 * У бота апдейты копятся на стороне Telegram и приезжают вебхуком после
 * возвращения. У личного номера — нет: MTProto пишет только в живой сокет, а
 * состояние апдейтов не переживает рестарт. Каждый деплой был дырой, в которую
 * проваливались сообщения клиентов.
 */
describe("catchUpSince", () => {
  const NOW = 1_800_000_000

  test("первое подключение ничего не разгребает", () => {
    // Иначе агент при подключении номера разом ответил бы на сутки переписки,
    // включая те чаты, где владелец давно ответил сам.
    expect(catchUpSince(null, NOW)).toBe(null)
  })

  test("после рестарта добирает ровно с отметки", () => {
    const marker = NOW - 120 // воркер лежал две минуты
    expect(catchUpSince(String(marker), NOW)).toBe(marker)
  })

  test("глубже суток не лезет даже после долгого простоя", () => {
    const marker = NOW - 30 * 24 * 60 * 60 // месяц простоя
    expect(catchUpSince(String(marker), NOW)).toBe(NOW - 24 * 60 * 60)
  })

  test("битая отметка = первое подключение, а не эпоха", () => {
    // Number("") === 0: без проверки докат ушёл бы к 1970-му и утащил всё,
    // что вернут getMessages, в очередь ответов.
    expect(catchUpSince("", NOW)).toBe(null)
    expect(catchUpSince("nope", NOW)).toBe(null)
    expect(catchUpSince("0", NOW)).toBe(null)
  })
})
