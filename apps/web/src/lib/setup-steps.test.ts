import { describe, expect, test } from "bun:test"
import { type SetupState, setupPlan } from "./setup-steps"

const state = (over: Partial<SetupState> = {}): SetupState => ({
  agents: 0,
  knowledge: 0,
  channels: 0,
  tested: 0,
  agentId: null,
  ...over,
})

/**
 * Полоска шагов мастера запуска: куда ведёт «Пропустить / Дальше» и какие
 * шаги — ссылки. Ошибка здесь — это тупик посреди первого запуска.
 */
describe("setupPlan", () => {
  test("пустой кабинет: с агента «пропустить» ведёт к прайсу, проверка без агента недоступна", () => {
    const plan = setupPlan(state(), "agent")
    expect(plan.done).toEqual({ agent: false, knowledge: false, test: false, channel: false })
    expect(plan.href.test).toBeNull()
    expect(plan.nextKey).toBe("knowledge")
    expect(plan.nextHref).toBe("/app/knowledge?from=onboarding")
  })

  test("без агента с прайса «пропустить» перешагивает недоступную проверку — к каналу", () => {
    const plan = setupPlan(state(), "knowledge")
    expect(plan.nextKey).toBe("channel")
    expect(plan.nextHref).toBe("/app/integrations?from=onboarding")
  })

  test("созданный агент — уже не ссылка: вторая попытка упёрлась бы в лимит тарифа", () => {
    const plan = setupPlan(state({ agents: 1, agentId: "a1" }), "knowledge")
    expect(plan.done.agent).toBe(true)
    expect(plan.href.agent).toBeNull()
  })

  test("вопрос по прайсу задаётся сам, только когда прайс есть, а проверки ещё не было", () => {
    const noPrice = setupPlan(state({ agents: 1, agentId: "a1" }), "knowledge")
    expect(noPrice.href.test).toBe("/app/agents/a1/playground?from=onboarding")

    const ready = setupPlan(state({ agents: 1, agentId: "a1", knowledge: 1 }), "knowledge")
    expect(ready.nextHref).toBe("/app/agents/a1/playground?from=onboarding&ask=1")

    const asked = setupPlan(
      state({ agents: 1, agentId: "a1", knowledge: 1, tested: 1 }),
      "knowledge",
    )
    expect(asked.href.test).toBe("/app/agents/a1/playground?from=onboarding")
  })

  test("последний шаг: дальше — панель, и «все шаги пройдены» только когда пройдены все", () => {
    const left = setupPlan(state({ agents: 1, agentId: "a1", knowledge: 1, tested: 1 }), "channel")
    expect(left.nextKey).toBeNull()
    expect(left.nextHref).toBe("/app/dashboard")
    expect(left.allDone).toBe(false)

    const all = setupPlan(
      state({ agents: 1, agentId: "a1", knowledge: 2, tested: 3, channels: 1 }),
      "channel",
    )
    expect(all.allDone).toBe(true)
  })

  test("API не ответил — полоска без отметок, но переходы работают", () => {
    const plan = setupPlan(null, "test")
    expect(Object.values(plan.done).every((d) => d === false)).toBe(true)
    expect(plan.index).toBe(2)
    expect(plan.nextHref).toBe("/app/integrations?from=onboarding")
  })
})
