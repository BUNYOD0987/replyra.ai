/**
 * Model IDs are resolved by the Vercel AI Gateway (AI_GATEWAY_API_KEY).
 * Passing a plain `"provider/model"` string to an AI SDK v7 agent routes
 * through the gateway automatically — no provider package needed.
 *
 * Decision (see docs/plans/2026-07-05-phase-3.md §8): primary model is
 * Gemini 3.1 Flash-Lite (1M context, cheap, verified to answer in Uzbek).
 */
export const DEFAULT_MODEL = "google/gemini-3.1-flash-lite";
export const FALLBACK_MODEL = "openai/gpt-4o-mini";
export const EMBEDDING_MODEL = "openai/text-embedding-3-small"; // Phase 6 (RAG)
