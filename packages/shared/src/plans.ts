/**
 * Single source of truth for subscription plans.
 *
 * Prices and quotas are defined HERE — not hardcoded in i18n files, components,
 * or API handlers. Change a number in this file and it propagates to the API
 * (quotas, checkout), the billing page, and (via the /billing/plans endpoint)
 * any consumer that fetches plan data.
 *
 * All amounts are in UZS (sum). Payment providers use tiyin (1/100 UZS);
 * use {@link planPriceTiyin} to convert.
 */

export type PlanId = "free" | "start" | "pro" | "business" | "enterprise"

export type LocalizedText = {
  uz: string
  ru: string
  en: string
}

export type Plan = {
  id: PlanId
  name: LocalizedText
  /** Monthly price in UZS. 0 = free. */
  priceUZS: number
  /** Message quota per billing period (month). 0 = unlimited. */
  messageQuota: number
  /** AI Gateway model id the plan's agents run on — the model ladder is the
   *  headline upgrade: the higher the plan, the more capable the model. */
  model: string
  /** Human label for the model, shown on pricing/billing (e.g. "Gemini 3.1 Flash"). */
  modelLabel: string
  features: {
    uz: string[]
    ru: string[]
    en: string[]
  }
  /** Highlighted on the landing page. */
  popular?: boolean
  /** Voice add-on pricing (UZS per minute), if the plan includes Voice. */
  voice?: { pricePerMin: number; minMinutes: number; name: LocalizedText }
}

export const PLANS: Record<PlanId, Plan> = {
  free: {
    id: "free",
    name: { uz: "Start", ru: "Start", en: "Start" },
    priceUZS: 0,
    messageQuota: 500,
    model: "google/gemini-3.1-flash-lite",
    modelLabel: "Gemini 3.1 Flash-Lite",
    features: {
      uz: ["1 ta agent", "500 xabar/oy", "1 kanal", "Asosiy tahlil"],
      ru: ["1 агент", "500 сообщений/мес", "1 канал", "Базовая аналитика"],
      en: ["1 agent", "500 messages/mo", "1 channel", "Basic analytics"],
    },
  },
  pro: {
    id: "pro",
    name: { uz: "Pro", ru: "Pro", en: "Pro" },
    priceUZS: 790_000,
    messageQuota: 5_000,
    model: "google/gemini-3.1-flash",
    modelLabel: "Gemini 3.1 Flash",
    features: {
      uz: [
        "8 ta agent",
        "5 000 xabar/oy",
        "3 kanal",
        "Tahlil va hisobotlar",
        "Click/Payme to'lovlar",
      ],
      ru: [
        "8 агентов",
        "5 000 сообщений/мес",
        "3 канала",
        "Аналитика и отчёты",
        "Оплата Click/Payme",
      ],
      en: [
        "8 agents",
        "5,000 messages/mo",
        "3 channels",
        "Analytics & reports",
        "Click/Payme payments",
      ],
    },
  },
  business: {
    id: "business",
    name: { uz: "Business", ru: "Business", en: "Business" },
    priceUZS: 2_490_000,
    messageQuota: 15_000,
    popular: true,
    model: "google/gemini-3.5-flash",
    modelLabel: "Gemini 3.5 Flash",
    features: {
      uz: [
        "20 ta agent",
        "15 000 xabar/oy",
        "Barcha kanallar",
        "RAG knowledge base",
        "Workflow builder",
        "CRM",
        "Priority qo'llab-quvvatlash",
      ],
      ru: [
        "20 агентов",
        "15 000 сообщений/мес",
        "Все каналы",
        "База знаний RAG",
        "Workflow builder",
        "CRM",
        "Приоритетная поддержка",
      ],
      en: [
        "20 agents",
        "15,000 messages/mo",
        "All channels",
        "RAG knowledge base",
        "Workflow builder",
        "CRM",
        "Priority support",
      ],
    },
  },
  enterprise: {
    id: "enterprise",
    name: { uz: "Enterprise", ru: "Enterprise", en: "Enterprise" },
    priceUZS: 0, // by quote
    messageQuota: 0, // unlimited
    model: "google/gemini-3.1-pro",
    modelLabel: "Gemini 3.1 Pro",
    features: {
      uz: [
        "Cheksiz agentlar",
        "Maxsus kvota",
        "O'z serveringiz (ZRU-547)",
        "White-label",
        "Shaxsiy integratsiya",
        "24/7 qo'llab-quvvatlash",
      ],
      ru: [
        "Безлимит агентов",
        "Кастомные квоты",
        "Свой сервер (ЗРУ-547)",
        "White-label",
        "Личная интеграция",
        "Поддержка 24/7",
      ],
      en: [
        "Unlimited agents",
        "Custom quotas",
        "Your own server (ZRU-547)",
        "White-label",
        "Custom integration",
        "24/7 support",
      ],
    },
  },
  // "start" kept as an alias for the legacy free tier id used in some flows.
  // Prefer "free" in new code.
  start: {
    id: "start",
    name: { uz: "Start", ru: "Start", en: "Start" },
    priceUZS: 0,
    messageQuota: 500,
    model: "google/gemini-3.1-flash-lite",
    modelLabel: "Gemini 3.1 Flash-Lite",
    features: {
      uz: ["1 ta agent", "500 xabar/oy", "1 kanal", "Asosiy tahlil"],
      ru: ["1 агент", "500 сообщений/мес", "1 канал", "Базовая аналитика"],
      en: ["1 agent", "500 messages/mo", "1 channel", "Basic analytics"],
    },
  },
}

/** Plans that require payment (excludes free/enterprise). */
export const PAID_PLANS: readonly PlanId[] = ["pro", "business"]

/** Voice add-on tiers (UZS per minute). Separate from chat plans. */
export const VOICE_PLANS: Array<{
  id: string
  name: LocalizedText
  pricePerMin: number
  minMinutes: number
  popular?: boolean
}> = [
  {
    id: "voice_starter",
    name: {
      uz: "Voice Starter",
      ru: "Voice Starter",
      en: "Voice Starter",
    },
    pricePerMin: 1_500,
    minMinutes: 100,
  },
  {
    id: "voice_business",
    name: {
      uz: "Voice Business",
      ru: "Voice Business",
      en: "Voice Business",
    },
    pricePerMin: 1_200,
    minMinutes: 500,
    popular: true,
  },
]

/** Resolve a plan by id. Returns undefined for unknown ids. */
export function getPlan(id: string): Plan | undefined {
  return PLANS[id as PlanId]
}

/**
 * The AI Gateway model id a workspace runs on, decided by its plan — the model
 * ladder is the core upsell (higher plan → more capable model). Unknown or
 * missing plan falls back to the free-tier model, so a reply is never blocked
 * on a bad plan value. This is the single source of truth: change a plan's
 * model here and every channel picks it up.
 */
export function getPlanModel(id: string): string {
  return (PLANS[id as PlanId] ?? PLANS.free).model
}

/** Convert a UZS amount to tiyin (1 UZS = 100 tiyin). Payme/Click use tiyin. */
export function toTiyin(uzs: number): number {
  return Math.round(uzs * 100)
}

/** Inverse of {@link toTiyin}. */
export function fromTiyin(tiyin: number): number {
  return Math.round(tiyin / 100)
}

/** Plan price in tiyin (convenience). */
export function planPriceTiyin(plan: Plan): number {
  return toTiyin(plan.priceUZS)
}

/** Billing period length in days. */
export const BILLING_PERIOD_DAYS = 30
