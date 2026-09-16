import { expect, test } from "bun:test"
import { agentLimit } from "./agent-limit"

/**
 * Одно условие решает и карточку-апселл в списке агентов, и то, откроется ли
 * форма нового агента. QA: на Start форма заполнялась целиком, и только API
 * отвечал 403 — человек узнавал о лимите после работы, а не до.
 */
test("Start с одним агентом — лимит исчерпан, предлагаем Lite", () => {
  expect(agentLimit({ plan: "start" }, 1, "ru")).toEqual({
    reached: true,
    limit: 1,
    upsellPlan: "Lite",
  })
  expect(agentLimit({ plan: "free" }, 1, "ru").reached).toBe(true)
})

test("пока лимит не исчерпан — форма доступна", () => {
  expect(agentLimit({ plan: "start" }, 0, "ru").reached).toBe(false)
  expect(agentLimit({ plan: "lite" }, 1, "ru").reached).toBe(false)
})

test("безлимитный тариф не гейтится", () => {
  expect(agentLimit({ plan: "enterprise" }, 500, "ru").reached).toBe(false)
})

test("подписка неизвестна (сбой API) — не гейтим: лимит проверит сам API", () => {
  expect(agentLimit(null, 5, "ru").reached).toBe(false)
  expect(agentLimit({}, 5, "ru").reached).toBe(false)
})
