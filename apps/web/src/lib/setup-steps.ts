/** Шаги мастера первого запуска — в том порядке, в каком их проходят. */
export const SETUP_STEPS = ["agent", "knowledge", "test", "channel"] as const
export type SetupStepKey = (typeof SETUP_STEPS)[number]

/** Что уже настроено в воркспейсе — ответ GET /metrics/setup. */
export type SetupState = {
  agents: number
  knowledge: number
  channels: number
  tested: number
  /** Самый новый агент: к нему ведёт шаг «проверка». */
  agentId: string | null
}

/**
 * Куда ведёт каждый шаг мастера и что на нём уже сделано. Вынесено из
 * разметки, чтобы правила переходов проверялись тестом, а не глазами.
 *
 * Шаг «агент» после создания — не ссылка: вторая попытка упёрлась бы в лимит
 * тарифа. «Проверка» без агента недоступна — проверять нечего. Вопрос по
 * прайсу задаётся сам (ask=1), только когда прайс уже есть, а проверки ещё не
 * было: без прайса это был бы платный ответ «уточню у коллеги».
 */
export function setupPlan(state: SetupState | null, current: SetupStepKey) {
  const done: Record<SetupStepKey, boolean> = {
    agent: (state?.agents ?? 0) > 0,
    knowledge: (state?.knowledge ?? 0) > 0,
    test: (state?.tested ?? 0) > 0,
    channel: (state?.channels ?? 0) > 0,
  }
  const agentId = state?.agentId ?? null
  const href: Record<SetupStepKey, string | null> = {
    agent: done.agent ? null : "/app/agents/new?from=onboarding",
    knowledge: "/app/knowledge?from=onboarding",
    test: agentId
      ? `/app/agents/${agentId}/playground?from=onboarding${done.knowledge && !done.test ? "&ask=1" : ""}`
      : null,
    channel: "/app/integrations?from=onboarding",
  }
  const index = SETUP_STEPS.indexOf(current)
  // Следующий доступный шаг; за последним — панель.
  const nextKey = SETUP_STEPS.slice(index + 1).find((k) => href[k] !== null) ?? null
  return {
    done,
    href,
    index,
    nextKey,
    nextHref: nextKey ? (href[nextKey] as string) : "/app/dashboard",
    allDone: SETUP_STEPS.every((k) => done[k]),
  }
}
