import { Output, generateText } from "ai"
import { z } from "zod"
import { DEFAULT_MODEL, FALLBACK_MODEL, modelCallSettings } from "./models"

/**
 * «Настроить в чате с ИИ»: владелец отвечает на несколько вопросов о своём
 * бизнесе, а из ответов собирается агент.
 *
 * Вопросы задаёт модель, а не анкета: клинику спрашивают про запись и врачей,
 * кафе — про доставку и бронь. Но всё, что уходит дальше, проходит через
 * жёсткую схему и нормализацию — в агента попадает не «что сказала модель», а
 * проверенные поля.
 *
 * Что модель НЕ пишет: саму инструкцию агента. Её основа — наши готовые
 * заготовки по типу бизнеса (в них правила, которые нельзя потерять: клиника
 * не ставит диагнозов, никто не выдумывает цены). От модели — только тип
 * бизнеса, факты со слов владельца и его пожелания к поведению агента.
 */

/** Типы бизнеса — ключи заготовок кабинета (apps/web: PROMPT_TEMPLATES) и
 *  «other», когда ни одна не подходит. Тест в apps/web сверяет списки. */
export const SETUP_BUSINESS_TYPES = [
  "shop",
  "food",
  "services",
  "clinic",
  "beauty",
  "auto",
  "realty",
  "courses",
  "furniture",
  "other",
] as const
export type SetupBusinessType = (typeof SETUP_BUSINESS_TYPES)[number]

export const SETUP_LOCALES = ["ru", "uz", "en"] as const
export type SetupLocale = (typeof SETUP_LOCALES)[number]

/** Сколько ответов владельца принимаем, прежде чем собрать агента без новых
 *  вопросов. Обещание на экране — «около двух минут». */
export const SETUP_MAX_ANSWERS = 6
/** Потолки текста: ответ владельца и вопрос модели. Длиннее — уже не беседа. */
export const SETUP_MAX_ANSWER_CHARS = 1000
export const SETUP_MAX_QUESTION_CHARS = 600

export type SetupTurn = { role: "assistant" | "user"; text: string }

export type SetupDraft = {
  /** Название бизнеса, как его написал владелец. Может быть пустым — тогда
   *  кабинет попросит вписать его перед созданием. */
  name: string
  businessType: SetupBusinessType
  /** Факты для клиентов (адрес, часы, доставка, оплата) — по одному в строке.
   *  Уходят в базу знаний отдельным источником «О компании». */
  about: string[]
  /** Пожелания владельца к поведению агента — дописываются к инструкции. */
  rules: string[]
}

export type SetupStep =
  | { done: false; question: string; suggestions: string[] }
  | { done: true; draft: SetupDraft }

const draftSchema = z.object({
  name: z.string(),
  businessType: z.enum(SETUP_BUSINESS_TYPES),
  about: z.array(z.string()),
  rules: z.array(z.string()),
})

const stepSchema = z.object({
  done: z.boolean(),
  question: z.string().nullable(),
  suggestions: z.array(z.string()),
  draft: draftSchema.nullable(),
})

const LANGUAGE: Record<SetupLocale, string> = {
  ru: "Russian",
  uz: "Uzbek (Latin script)",
  en: "English",
}

/** Сколько ответов владельца уже есть в переписке. */
export function countAnswers(turns: SetupTurn[]): number {
  return turns.filter((t) => t.role === "user").length
}

/** Что класть в черновик — одно и то же в обеих инструкциях. */
const DRAFT_FIELDS = [
  "- name: the business name exactly as the owner wrote it, without quotes. Empty string if the owner never named it.",
  '- businessType: the closest of shop, food, services, clinic, beauty, auto, realty, courses, furniture; "other" if none fits.',
  "- about: facts for the business's customers — what it sells or does, address, working hours, delivery, payment, contacts. One short complete sentence per item, in the owner's language. ONLY what the owner stated: never invent and never add what is typical for such a business. Keep every number, amount, address, phone and name exactly as the owner wrote it — a delivery fee or a minimum order the owner mentioned must stay in the fact.",
  "- rules: the owner's wishes about how the agent behaves — what to collect for an order or booking, what never to promise, whom to hand over to. One short imperative sentence per item, addressed to the agent, in the owner's language. [] if the owner expressed none.",
]

const INTRO = [
  "You are the setup assistant of Replyra — a service where a small business in Uzbekistan gets an AI agent that answers its customers in Telegram, Instagram and on its website.",
  "You are interviewing the OWNER of the business to configure their agent. You are not talking to a customer and you are not the agent itself.",
]

/**
 * Инструкция интервьюеру. Служебный текст на английском — как и остальные
 * служебные инструкции продукта: модели понимают его устойчивее всего, а язык
 * вопросов задаётся отдельной строкой.
 */
export function buildSetupSystemPrompt(args: { locale: SetupLocale; answers: number }): string {
  const left = Math.max(0, SETUP_MAX_ANSWERS - args.answers)
  return [
    ...INTRO,
    "",
    `Write in ${LANGUAGE[args.locale]}. If the owner clearly writes in another of these languages — Uzbek, Russian, English — switch to it.`,
    "Ask ONE short question at a time: at most two sentences, plain words, no emojis, no flattery, no summaries of what the owner said.",
    "",
    "What to learn (skip everything the owner has already told you):",
    "1. The business name and what it sells or does.",
    "2. Where it is (city and address, or online only) and its working hours.",
    "3. How customers get the product or service: delivery (where, how much, how fast) and pickup — or, for services, how booking works.",
    "4. How customers pay.",
    "5. What the agent should do when a customer is ready to buy or book: which details to collect, and which phone or contact to give when a human is needed.",
    "6. Anything the agent must never say or promise, and other special wishes.",
    "",
    "Adapt to the business: a clinic is asked about appointments and doctors, not delivery; a cafe about delivery and table booking; a training centre about trial lessons.",
    "Do NOT ask for prices, the price list, the menu or the product catalogue — the owner uploads those as a file in the next step. Do not ask about anything outside the list above.",
    "If the owner does not know, has none, or wants to skip — accept it and move on. Never repeat a question.",
    `You may ask at most ${SETUP_MAX_ANSWERS} questions in total; ${left} left. Finish earlier once the list is covered, but not before the owner has answered at least 3 questions.`,
    "",
    "When you ask a question return: done=false, question=<the question>, draft=null, and suggestions = up to 3 very short ready-made answers the owner could tap (2–4 words each, in the owner's language) — only when typical answers exist, otherwise [].",
    'Suggestions are generic choices only ("No delivery", "Online only", "Cash and card", "No special wishes"). Never put a made-up address, city, hours, number or name into a suggestion — the owner would tap it and it would become a false fact.',
    "",
    "When you finish return: done=true, question=null, suggestions=[], and draft:",
    ...DRAFT_FIELDS,
  ].join("\n")
}

/**
 * Инструкция для сборки черновика, когда вопросов больше не будет: владелец
 * ответил на все шесть или нажал «хватит вопросов».
 *
 * Отдельная инструкция и отдельная схема, а не приписка «закончи сейчас» к
 * интервью. Приписку обе модели игнорировали (проверено на живых): пока в той
 * же инструкции написано «задавай вопросы», они задают следующий. Здесь
 * вопросу просто некуда попасть — в схеме ответа его нет.
 */
export function buildSetupDraftPrompt(): string {
  return [
    ...INTRO,
    "",
    "The interview is finished. From the transcript, fill in the agent draft. Do not ask anything and do not comment.",
    "",
    ...DRAFT_FIELDS,
  ].join("\n")
}

/** Переписка одним сообщением: так её одинаково понимают все поставщики
 *  (не каждый принимает диалог, начинающийся с реплики ассистента). */
export function renderTranscript(turns: SetupTurn[], mode: "ask" | "draft" = "ask"): string {
  const lines = turns.map((t) => `${t.role === "user" ? "OWNER" : "ASSISTANT"}: ${t.text.trim()}`)
  return [
    mode === "draft" ? "INTERVIEW TRANSCRIPT:" : "INTERVIEW SO FAR:",
    ...lines,
    "",
    mode === "draft" ? "Return the draft." : "Return the next step.",
  ].join("\n")
}

const QUOTES = /^[\s"'«»“”„‘’]+|[\s"'«»“”„‘’]+$/g

function cleanList(items: string[], maxItems: number, maxChars: number): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of items) {
    // Модель иногда сама ставит маркер списка — у нас маркеры расставляет кабинет.
    const item = raw
      .replace(/^\s*(?:[-–—•*]|\d+[.)])\s*/, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, maxChars)
    const key = item.toLowerCase()
    if (!item || seen.has(key)) continue
    seen.add(key)
    out.push(item)
    if (out.length === maxItems) break
  }
  return out
}

function cleanDraft(draft: z.infer<typeof draftSchema>): SetupDraft {
  return {
    name: draft.name.replace(QUOTES, "").replace(/\s+/g, " ").slice(0, 100).trim(),
    businessType: draft.businessType,
    about: cleanList(draft.about, 12, 300),
    rules: cleanList(draft.rules, 8, 300),
  }
}

/** Ответ на «собери черновик». `null` — не черновик. */
export function normalizeSetupDraft(raw: unknown): SetupStep | null {
  const parsed = draftSchema.safeParse(raw)
  return parsed.success ? { done: true, draft: cleanDraft(parsed.data) } : null
}

/**
 * Привести шаг интервью к тому, что можно показать владельцу. `null` — ответ
 * непригоден (нет вопроса при done=false, нет черновика при done=true):
 * вызывающий попробует запасную модель или вернёт ошибку.
 */
export function normalizeSetupStep(raw: unknown): SetupStep | null {
  const parsed = stepSchema.safeParse(raw)
  if (!parsed.success) return null
  const step = parsed.data

  if (step.done) return step.draft ? { done: true, draft: cleanDraft(step.draft) } : null

  const question = (step.question ?? "").trim().slice(0, SETUP_MAX_QUESTION_CHARS)
  if (!question) return null
  // Подсказка с цифрой — это выдуманные часы, цена или адрес («Ежедневно с 10
  // до 20»): владелец нажмёт её, и неправда станет фактом о его магазине.
  // Просьбы в инструкции модели не хватало — видел на живом прогоне.
  const suggestions = cleanList(step.suggestions, 6, 40).filter((x) => !/\d/.test(x))
  return { done: false, question, suggestions: suggestions.slice(0, 3) }
}

/** Один вызов модели. Вынесен параметром, чтобы тесты проверяли логику
 *  интервью без сети. */
export type SetupGenerate = (args: {
  /** ask — следующий шаг интервью; draft — только черновик, без вопросов. */
  mode: "ask" | "draft"
  model: string
  system: string
  prompt: string
  timeoutMs: number
}) => Promise<unknown>

const defaultGenerate: SetupGenerate = async ({ mode, model, system, prompt, timeoutMs }) => {
  const result = await generateText({
    ...modelCallSettings(model),
    system,
    prompt,
    output:
      mode === "draft"
        ? Output.object({ schema: draftSchema })
        : Output.object({ schema: stepSchema }),
    maxOutputTokens: 900,
    temperature: 0.3,
    // Повторы SDK съели бы весь запас времени: у нас свой повтор на запасной модели.
    maxRetries: 0,
    abortSignal: AbortSignal.timeout(timeoutMs),
  })
  return result.output
}

/**
 * Время на одну попытку. Кабинет ждёт ответа API 20 секунд (api-fetch.ts) —
 * две попытки обязаны уложиться в них с запасом, иначе владелец увидит обрыв
 * раньше, чем запасная модель успеет ответить.
 */
const ATTEMPT_TIMEOUT_MS = 8_500

/**
 * Следующий шаг интервью: вопрос или готовый черновик агента.
 *
 * Сбой или непригодный ответ основной модели — одна попытка на запасной.
 * Бросает, если не справились обе: без черновика продолжать нечем, а кабинет
 * покажет «не получилось» и кнопку «повторить».
 */
export async function runSetupInterview(
  args: { locale: SetupLocale; turns: SetupTurn[]; finish?: boolean },
  generate: SetupGenerate = defaultGenerate,
): Promise<SetupStep> {
  const answers = countAnswers(args.turns)
  const mode = args.finish || answers >= SETUP_MAX_ANSWERS ? "draft" : "ask"
  const system =
    mode === "draft"
      ? buildSetupDraftPrompt()
      : buildSetupSystemPrompt({ locale: args.locale, answers })
  const prompt = renderTranscript(args.turns, mode)

  for (const model of [DEFAULT_MODEL, FALLBACK_MODEL]) {
    try {
      const raw = await generate({ mode, model, system, prompt, timeoutMs: ATTEMPT_TIMEOUT_MS })
      const step = mode === "draft" ? normalizeSetupDraft(raw) : normalizeSetupStep(raw)
      if (step) return step
      console.warn(`[ai] интервью настройки: непригодный ответ модели ${model}`)
    } catch (e) {
      console.warn(
        `[ai] интервью настройки: сбой модели ${model}:`,
        e instanceof Error ? e.name : "unknown",
      )
    }
  }
  throw new Error("setup_interview_failed")
}
