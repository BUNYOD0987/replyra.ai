/**
 * Какую ошибку показать под вопросом демо (home.demo.*).
 *
 * Лимиты /demo/ask суточные (apps/api/src/modules/demo): 10 вопросов с адреса
 * и общий бюджет на всех. Прежнее «попробуйте через минуту» при них врало —
 * посетитель пробовал снова и до конца суток видел ту же ошибку. Остальное
 * (сеть, API молчит, демо не засеяно) — действительно временное.
 */
export type DemoErrorKey = "error" | "errorLimit"

const DAILY_LIMITS = new Set(["rate_limited", "demo_busy"])

export function demoErrorKey(body: unknown): DemoErrorKey {
  const code =
    body && typeof body === "object" && "error" in body ? (body as { error: unknown }).error : null
  return typeof code === "string" && DAILY_LIMITS.has(code) ? "errorLimit" : "error"
}
