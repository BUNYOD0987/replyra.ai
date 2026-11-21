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

export type PlanId = "free" | "start" | "lite" | "pro" | "business" | "enterprise"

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
  /**
   * Monthly API token cap for the Developer API (chat completions), summed
   * prompt+completion. 0 = the API is not part of the plan.
   */
  apiTokenQuota: number
  /** Max agents the workspace may create. 0 = unlimited. */
  agentLimit: number
  /** Max connected channels (bots + accounts across TG/IG/WA). 0 = unlimited. */
  channelLimit: number
  /** Which channel families the plan may connect: Start — только Telegram. */
  allowedChannels: "telegram" | "all"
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
    apiTokenQuota: 0,
    agentLimit: 1,
    channelLimit: 1,
    allowedChannels: "telegram",
    model: "google/gemini-3.1-flash-lite",
    modelLabel: "Gemini 3.1 Flash-Lite",
    features: {
      uz: [
        "1 ta agent",
        "Telegram-bot + saytdagi chat",
        "500 xabar/oy",
        "AI-model: Gemini 3.1 Flash-Lite",
        "Bilimlar bazasi va CRM",
        "Asosiy tahlil",
      ],
      ru: [
        "1 агент",
        "Telegram-бот + чат на сайте",
        "500 сообщений/мес",
        "ИИ-модель: Gemini 3.1 Flash-Lite",
        "База знаний и CRM",
        "Базовая аналитика",
      ],
      en: [
        "1 agent",
        "Telegram bot + website chat",
        "500 messages/mo",
        "AI model: Gemini 3.1 Flash-Lite",
        "Knowledge base & CRM",
        "Basic analytics",
      ],
    },
  },
  lite: {
    id: "lite",
    name: { uz: "Lite", ru: "Lite", en: "Lite" },
    // Входной платный тариф: закрывает разрыв Start(0) → Pro(790k), в котором
    // конкуренты продают «ботов» за ~70–150k. Модель та же, что на Start:
    // лесенка моделей остаётся апселлом Pro/Business.
    priceUZS: 149_000,
    // 13.11.2026: 2 000 → 3 000, чтобы диалог из шести ответов стоил меньше
    // 300 сум — столько берёт за клиента Zowy. Наш расход на ИИ при полной
    // загрузке ~$1,4 из ~$11,5 выручки (замер 13.11, Flash-Lite $0,00047/ответ).
    messageQuota: 3_000,
    apiTokenQuota: 2_000_000,
    agentLimit: 2,
    channelLimit: 2,
    allowedChannels: "telegram",
    model: "google/gemini-3.1-flash-lite",
    modelLabel: "Gemini 3.1 Flash-Lite",
    features: {
      uz: [
        "Startʼdagi hammasi",
        "2 ta agent",
        "2 kanal",
        "3 000 xabar/oy",
        "AI-model: Gemini 3.1 Flash-Lite",
      ],
      ru: [
        "Всё из Start",
        "2 агента",
        "2 канала",
        "3 000 сообщений/мес",
        "ИИ-модель: Gemini 3.1 Flash-Lite",
      ],
      en: [
        "Everything in Start",
        "2 agents",
        "2 channels",
        "3,000 messages/mo",
        "AI model: Gemini 3.1 Flash-Lite",
      ],
    },
  },
  pro: {
    id: "pro",
    name: { uz: "Pro", ru: "Pro", en: "Pro" },
    priceUZS: 790_000,
    // 13.11.2026: 5 000 → 16 000 по той же причине, что и у Lite. Расход на ИИ
    // при полной загрузке ~$16 из ~$61 выручки ($0,0010/ответ после отключения
    // лишних «размышлений» модели).
    messageQuota: 16_000,
    apiTokenQuota: 10_000_000,
    agentLimit: 8,
    channelLimit: 3,
    allowedChannels: "all",
    // NOT "google/gemini-3.1-flash": that id does not exist on the AI Gateway
    // (404 "Model not found" — only -flash-lite and -flash-image ship under
    // 3.1). Every Pro workspace therefore failed its first generation: the
    // channels silently fell back to openai/gpt-4o-mini — a customer paying
    // 790 000/mo for Gemini got a cheaper OpenAI model plus a wasted
    // round-trip per reply — and /chat + the widget, which call buildAgent
    // directly with no fallback, errored outright.
    model: "google/gemini-3-flash",
    modelLabel: "Gemini 3 Flash",
    features: {
      uz: [
        "Liteʼdagi hammasi",
        "8 ta agent",
        "3 kanal",
        "16 000 xabar/oy",
        "Aqlliroq AI: Gemini 3 Flash",
        "Tahlil va hisobotlar",
      ],
      ru: [
        "Всё из Lite",
        "8 агентов",
        "3 канала",
        "16 000 сообщений/мес",
        "ИИ умнее: Gemini 3 Flash",
        "Аналитика и отчёты",
      ],
      en: [
        "Everything in Lite",
        "8 agents",
        "3 channels",
        "16,000 messages/mo",
        "Smarter AI: Gemini 3 Flash",
        "Analytics & reports",
      ],
    },
  },
  business: {
    id: "business",
    name: { uz: "Business", ru: "Business", en: "Business" },
    priceUZS: 2_490_000,
    // 13.11.2026: 15 000 → 50 000. Расход на ИИ при полной загрузке ~$75 из
    // ~$193 выручки ($0,0015/ответ на gemini-3.8-flash); с большими базами
    // знаний выйдет дороже — следить по первым клиентам.
    messageQuota: 50_000,
    apiTokenQuota: 30_000_000,
    agentLimit: 20,
    channelLimit: 0,
    allowedChannels: "all",
    popular: true,
    // 13.11.2026: вместо gemini-3.5-flash. На замере (24 вопроса uz/ru/en, два
    // прогона) точность та же, а ответ с минимальными «размышлениями» стоит
    // $0,0015 против $0,0069 и приходит не медленнее прежнего (~3,2 с). Чуть
    // быстрее (2,0–2,7 с), но вдвое дороже — gemini-3.5-flash с той же
    // настройкой; вернуть её — одна строка здесь и подпись ниже.
    model: "google/gemini-3.8-flash",
    modelLabel: "Gemini 3.8 Flash",
    features: {
      uz: [
        "Proʼdagi hammasi",
        "20 ta agent",
        "Kanallar cheklanmagan (Telegram, sayt)",
        "50 000 xabar/oy",
        "Eng kuchli AI: Gemini 3.8 Flash",
        "Ustuvor qoʻllab-quvvatlash",
      ],
      ru: [
        "Всё из Pro",
        "20 агентов",
        "Без лимита каналов (Telegram, сайт)",
        "50 000 сообщений/мес",
        "Максимум ИИ: Gemini 3.8 Flash",
        "Приоритетная поддержка",
      ],
      en: [
        "Everything in Pro",
        "20 agents",
        "Unlimited channels (Telegram, website)",
        "50,000 messages/mo",
        "Top AI: Gemini 3.8 Flash",
        "Priority support",
      ],
    },
  },
  enterprise: {
    id: "enterprise",
    name: { uz: "Enterprise", ru: "Enterprise", en: "Enterprise" },
    priceUZS: 0, // by quote
    messageQuota: 0,
    apiTokenQuota: 0, // по договору: включим вручную тем, кому надо
    agentLimit: 0,
    channelLimit: 0, // unlimited
    allowedChannels: "all",
    model: "google/gemini-3.1-pro",
    modelLabel: "Gemini 3.1 Pro",
    features: {
      uz: [
        "Businessʼdagi hammasi",
        "Cheksiz agentlar va xabarlar",
        "Eng kuchli AI: Gemini 3.1 Pro",
        "Oʻzbekistonda server — shartnoma boʻyicha",
        "Shaxsiy integratsiya",
      ],
      ru: [
        "Всё из Business",
        "Безлимит агентов и сообщений",
        "Максимум ИИ: Gemini 3.1 Pro",
        "Сервер в Узбекистане — по договору",
        "Личная интеграция",
      ],
      en: [
        "Everything in Business",
        "Unlimited agents & messages",
        "Top AI: Gemini 3.1 Pro",
        "Server in Uzbekistan — by contract",
        "Custom integration",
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
    apiTokenQuota: 0,
    agentLimit: 1,
    channelLimit: 1,
    allowedChannels: "telegram",
    model: "google/gemini-3.1-flash-lite",
    modelLabel: "Gemini 3.1 Flash-Lite",
    features: {
      uz: [
        "1 ta agent",
        "Telegram-bot + saytdagi chat",
        "500 xabar/oy",
        "AI-model: Gemini 3.1 Flash-Lite",
        "Bilimlar bazasi va CRM",
        "Asosiy tahlil",
      ],
      ru: [
        "1 агент",
        "Telegram-бот + чат на сайте",
        "500 сообщений/мес",
        "ИИ-модель: Gemini 3.1 Flash-Lite",
        "База знаний и CRM",
        "Базовая аналитика",
      ],
      en: [
        "1 agent",
        "Telegram bot + website chat",
        "500 messages/mo",
        "AI model: Gemini 3.1 Flash-Lite",
        "Knowledge base & CRM",
        "Basic analytics",
      ],
    },
  },
}

/**
 * Тарифы, которые можно назначить: всё, кроме легаси-алиаса "start".
 *
 * "start" остался только ради воркспейсов, заведённых до переименования, и
 * скрыт из публичного списка /billing/plans. Но админская форма смены тарифа
 * брала ключи PLANS целиком и предлагала его наравне с остальными — назначив
 * его, платформа сажала клиента на тариф, которого нет на его же странице
 * «Оплата»: карточка «Текущий тариф» показывала сырое "start", а квота молча
 * становилась 500 сообщений. Один список для всех мест, где тариф выбирают.
 */
export const ASSIGNABLE_PLANS: readonly PlanId[] = ["free", "lite", "pro", "business", "enterprise"]

/** Plans that require payment (excludes free/enterprise). */
export const PAID_PLANS: readonly PlanId[] = ["lite", "pro", "business"]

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
// Только собственные ключи: id приходит из запроса, и "constructor" или
// "toString" иначе находили бы члены Object.prototype (класс бага /demo/ask).
export function getPlan(id: string): Plan | undefined {
  return Object.hasOwn(PLANS, id) ? PLANS[id as PlanId] : undefined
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

/**
 * Billing periods offered at checkout. `discountPct` is applied to the whole
 * period total (so 12 months at 20% ≈ paying for ~9.6 months). The longer the
 * commitment, the bigger the discount.
 */
export const BILLING_PERIODS = [
  { months: 1, discountPct: 0 },
  { months: 3, discountPct: 10 },
  { months: 12, discountPct: 20 },
] as const

export type BillingPeriodMonths = (typeof BILLING_PERIODS)[number]["months"] // 1 | 3 | 12

/** True for a supported billing period (1, 3, or 12 months). */
export function isBillingPeriod(months: number): months is BillingPeriodMonths {
  return BILLING_PERIODS.some((p) => p.months === months)
}

/** Discount percent (0–100) for a billing period. Unknown period → 0. */
export function periodDiscountPct(months: number): number {
  return BILLING_PERIODS.find((p) => p.months === months)?.discountPct ?? 0
}

/**
 * Total price in UZS for buying `plan` for `months` at once, with the period
 * discount applied, rounded to whole som. Free/quote plans (priceUZS 0) stay 0.
 */
export function periodPriceUZS(plan: Plan, months: BillingPeriodMonths): number {
  const pct = periodDiscountPct(months)
  return Math.round(plan.priceUZS * months * (1 - pct / 100))
}

/** {@link periodPriceUZS} in tiyin — the amount Payme/Click actually charge. */
export function periodPriceTiyin(plan: Plan, months: BillingPeriodMonths): number {
  return toTiyin(periodPriceUZS(plan, months))
}
