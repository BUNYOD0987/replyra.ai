/**
 * Заготовки инструкции агента (agents.templates.* в messages) содержат место
 * под название бизнеса: «НАЗВАНИЕ», «NOMI» или «NAME» — по языку кабинета.
 */

/**
 * Типы бизнеса, для которых есть готовая инструкция. Порядок — как на экране:
 * сначала самые частые. Тексты — agents.templates.<ключ> в трёх языках; тест
 * сверяет, что ни один ключ не забыт.
 */
export const PROMPT_TEMPLATES = [
  "shop",
  "food",
  "services",
  "clinic",
  "beauty",
  "auto",
  "realty",
  "courses",
  "furniture",
] as const

export type PromptTemplate = (typeof PROMPT_TEMPLATES)[number]

/** Заготовка в кавычках-ёлочках — ровно так она стоит в текстах шаблонов. */
const QUOTED_PLACEHOLDER = /«(?:НАЗВАНИЕ|NOMI|NAME)»/g

/**
 * Незаменённая заготовка в инструкции. Русскую ищем и без ёлочек: владелец
 * мог их стереть, а слово капсом в обычном тексте не встречается. Границы
 * слова — через \p{L}, а не \b: в JS \b знает только латиницу, и прежняя
 * проверка /\bНАЗВАНИЕ\b/ на русской заготовке не срабатывала никогда —
 * предупреждение видели только кабинеты на узбекском и английском.
 */
const LEFTOVER_PLACEHOLDER = /(?<![\p{L}\p{N}])НАЗВАНИЕ(?![\p{L}\p{N}])|«NOMI»|«NAME»/u

/**
 * Подставляет название бизнеса в заготовку.
 *
 * Один проход и функция замены. Раньше заготовки заменялись по очереди через
 * replaceAll со строкой: «$&», «$$» и «$`» в названии разбирались как шаблоны
 * замены («Top$&» превращался в «TopНАЗВАНИЕ»), а следующий проход находил
 * ключ уже внутри вставленного названия («NAME Store» → «NAME Store Store»).
 * Агент представлялся клиентам искажённым именем.
 */
export function fillTemplate(template: string, business: string): string {
  return template.replace(QUOTED_PLACEHOLDER, () => `«${business}»`)
}

/** Осталась ли в инструкции заготовка вместо названия бизнеса. */
export function hasTemplatePlaceholder(prompt: string): boolean {
  return LEFTOVER_PLACEHOLDER.test(prompt)
}

/**
 * Тип бизнеса из интервью «Настроить в чате с ИИ» → ключ заготовки. «other» и
 * всё незнакомое — null: берётся общая заготовка без отраслевых правил.
 * Список на стороне API (@replyra/ai: SETUP_BUSINESS_TYPES) — тест сверяет.
 */
export function templateForBusinessType(type: string): PromptTemplate | null {
  return (PROMPT_TEMPLATES as readonly string[]).includes(type) ? (type as PromptTemplate) : null
}

/** Строки поля «по одному в строке» → список: без пустых, без маркеров. */
export function linesOf(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.replace(/^\s*(?:[-–—•*])\s*/, "").trim())
    .filter(Boolean)
}

/**
 * Инструкция агента, собранного в чате: наша заготовка по типу бизнеса (в ней
 * правила, которые нельзя потерять) и ниже — пожелания владельца из интервью.
 * Факты о компании сюда НЕ идут: они живут в базе знаний. В инструкции агент
 * им не поверил бы — без найденного фрагмента ему велено не называть ни
 * адрес, ни часы (NO_KNOWLEDGE_DIRECTIVE в @replyra/ai).
 */
export function composeSetupPrompt(args: {
  template: string
  business: string
  rules: string[]
  /** Заголовок блока пожеланий на языке кабинета. */
  rulesTitle: string
}): string {
  const base = fillTemplate(args.template, args.business)
  if (args.rules.length === 0) return base
  return `${base}\n\n${args.rulesTitle}\n${args.rules.map((r) => `— ${r}`).join("\n")}`
}
