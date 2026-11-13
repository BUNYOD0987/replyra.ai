/**
 * Model IDs are resolved by the Vercel AI Gateway (AI_GATEWAY_API_KEY).
 * Passing a plain `"provider/model"` string to an AI SDK v7 agent routes
 * through the gateway automatically — no provider package needed.
 *
 * Decision: primary model is
 * Gemini 3.1 Flash-Lite (1M context, cheap, verified to answer in Uzbek).
 */
export const DEFAULT_MODEL = "google/gemini-3.1-flash-lite"
export const FALLBACK_MODEL = "openai/gpt-4o-mini"
export const EMBEDDING_MODEL = "openai/text-embedding-3-small" // Phase 6 (RAG)

/**
 * Модели, которым велено почти не «размышлять» перед ответом.
 *
 * Flash-модели старших тарифов по умолчанию рассуждают перед каждым ответом:
 * 400–500 токенов размышлений ради ответа в 60. Для вопроса «сколько стоит
 * доставка» по готовой выжимке из базы знаний это пустая трата: клиент ждёт
 * дольше, а размышления стоят дороже самого ответа.
 *
 * Замер 13.11.2026 — 24 вопроса (uz/ru/en: факты, «нет в базе», передача
 * человеку, провокации), два прогона. С `minimal` точность та же, а ответ:
 *   gemini-3-flash    3,8 с → 2,2 с, $0,0020 → $0,0010
 *   gemini-3.5-flash  3,5 с → 2,0–2,7 с, $0,0069 → $0,0030
 *   gemini-3.8-flash  5,3 с → 3,1–3,3 с, $0,0026 → $0,0015
 *
 * Список явный: сюда попадает только то, что замеряли. Flash-Lite не
 * рассуждает и так, а gemini-3.1-pro (Enterprise) и запасную модель не
 * проверяли — их поведение не трогаем.
 */
const MINIMAL_REASONING = new Set([
  "google/gemini-3-flash",
  "google/gemini-3.5-flash",
  "google/gemini-3.8-flash",
])

/**
 * Модель и её настройки вызова — одним объектом, чтобы каждый канал получал
 * их вместе: стоит забыть `reasoning` в одном месте, и там ответы снова станут
 * медленными и дорогими, а заметить это можно будет только по счёту.
 */
export function modelCallSettings(model: string | null | undefined): {
  model: string
  reasoning?: "minimal"
} {
  const id = model ?? DEFAULT_MODEL
  return MINIMAL_REASONING.has(id) ? { model: id, reasoning: "minimal" } : { model: id }
}
