import { expect, test } from "bun:test"
import { keepTyping, sendTyping } from "../src/services/telegram-typing"

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

function recorder() {
  const calls: Array<{ botId: string; chatId: string; businessConnectionId?: string }> = []
  return { calls, send: async (t: (typeof calls)[number]) => void calls.push(t) }
}

test("у бота статус уходит сразу и обновляется до stop()", async () => {
  const r = recorder()
  const typing = keepTyping({ botId: "b1", chatId: "42" }, { send: r.send, refreshMs: 20 })
  expect(r.calls.length).toBe(1)
  await wait(70)
  typing.stop()
  const afterStop = r.calls.length
  expect(afterStop).toBeGreaterThanOrEqual(3)
  await wait(60)
  expect(r.calls.length).toBe(afterStop)
})

test("потолок останавливает обновления, даже если stop() не позвали", async () => {
  const r = recorder()
  keepTyping({ botId: "b1", chatId: "42" }, { send: r.send, refreshMs: 10, maxMs: 35 })
  await wait(50)
  const capped = r.calls.length
  await wait(50)
  expect(r.calls.length).toBe(capped)
})

test("личный аккаунт — не печатаем от имени владельца", async () => {
  const r = recorder()
  keepTyping({ chatId: "42" }, { send: r.send, refreshMs: 10 }).stop()
  sendTyping({ chatId: "42" }, r.send)
  expect(r.calls.length).toBe(0)
})

test("бизнес-чат передаёт id подключения", () => {
  const r = recorder()
  sendTyping({ botId: "b1", chatId: "42", businessConnectionId: "c1" }, r.send)
  expect(r.calls[0]).toEqual({ botId: "b1", chatId: "42", businessConnectionId: "c1" })
})

test("сбой отправки не роняет вызывающего", async () => {
  const typing = keepTyping(
    { botId: "b1", chatId: "42" },
    { send: () => Promise.reject(new Error("401")), refreshMs: 10 },
  )
  await wait(30)
  typing.stop()
})
