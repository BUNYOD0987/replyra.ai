// Подпуть /plans, а не barrel: @replyra/shared реэкспортит net.ts (node:dns),
// а тип AgentLimit импортируют клиентские компоненты.
import { PLANS, type PlanId, getPlan } from "@replyra/shared/plans"

/** Порядок, в котором тарифы предлагаются апгрейдом. */
const LADDER: PlanId[] = ["free", "lite", "pro", "business"]

export type AgentLimit = {
  /** Лимит агентов тарифа исчерпан — нового не создать. */
  reached: boolean
  /** Сколько агентов разрешает тариф (0 — без лимита). */
  limit: number
  /** Ближайший тариф, где агентов больше, — его название на языке страницы. */
  upsellPlan: string | null
}

/**
 * Исчерпан ли лимит агентов и какой тариф предложить.
 *
 * Раньше лимит всплывал только ошибкой при создании — владелец узнавал о нём,
 * уже заполнив форму нового агента. Теперь одно и то же условие решает и
 * карточку-апселл в списке агентов, и то, откроется ли форма нового агента.
 * Проверку в API это не заменяет: там она остаётся законом, здесь — подсказка
 * до того, как человек потратил время.
 *
 * Подписка неизвестна (сбой запроса) — не гейтим: лучше форма и понятная
 * ошибка API, чем ложный запрет.
 */
export function agentLimit(sub: unknown, count: number, locale: string): AgentLimit {
  const plan = getPlan((sub as { plan?: string } | null)?.plan ?? "")
  if (!plan || plan.agentLimit === 0 || count < plan.agentLimit) {
    return { reached: false, limit: plan?.agentLimit ?? 0, upsellPlan: null }
  }
  const from = LADDER.indexOf(plan.id === "start" ? "free" : plan.id)
  const next = LADDER.slice(from + 1)
    .map((id) => PLANS[id])
    .find((p) => p.agentLimit === 0 || p.agentLimit > plan.agentLimit)
  return {
    reached: true,
    limit: plan.agentLimit,
    upsellPlan: next ? next.name[locale as "uz" | "ru" | "en"] : null,
  }
}
