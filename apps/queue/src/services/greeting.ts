/**
 * Приветствие на /start — без обращения к модели.
 *
 * /start отправляет боту КАЖДЫЙ новый человек, и это не вопрос покупателя, а
 * служебная команда Telegram. Раньше она уезжала в модель как обычное
 * сообщение: ответ стоил токенов, шёл пару секунд и приходил ПО-АНГЛИЙСКИ —
 * латиница «/start» уводила определение языка в en, и в промпт попадала
 * директива REPLY IN ENGLISH ONLY. Узбекская и русская аудитория получала
 * английское приветствие первым, что видела от продукта.
 *
 * Отвечаем сами: мгновенно, бесплатно и на языке человека.
 */

export type Lang = "uz" | "ru" | "en"

/** Голая команда /start (возможно с @username бота) и ничего больше. */
export function isStartCommand(text: string): boolean {
  return /^\s*\/start(@[a-z0-9_]+)?\s*$/i.test(text)
}

/**
 * Язык человека: сначала language_code из профиля Telegram — для команды без
 * слов это единственный честный сигнал. Незнакомый язык (турецкий, казахский)
 * → запасной язык агента: он ближе аудитории, чем английский по умолчанию.
 */
export function resolveLang(profile?: string | null, agent?: string | null): Lang {
  for (const raw of [profile, agent]) {
    const code = raw?.toLowerCase().split(/[-_]/)[0]
    if (code === "ru" || code === "uz" || code === "en") return code
  }
  return "uz"
}

const GREETING: Record<Lang, (name: string) => string> = {
  ru: (n) =>
    `Здравствуйте! Я ${n} — отвечаю на вопросы вместо оператора, круглосуточно.\n\nСпрашивайте, что интересует. Если не смогу помочь — передам вопрос человеку.`,
  uz: (n) =>
    `Assalomu alaykum! Men ${n} — operator oʻrniga savollarga javob beraman, kunning istalgan vaqtida.\n\nNima qiziqtirsa, soʻrang. Yordam bera olmasam — savolingizni odamga uzataman.`,
  en: (n) =>
    `Hello! I am ${n} — I answer questions instead of an operator, around the clock.\n\nAsk me anything. If I can't help, I'll pass your question to a human.`,
}

export function startGreeting(
  agentName: string,
  profileLang?: string | null,
  agentLang?: string | null,
): string {
  return GREETING[resolveLang(profileLang, agentLang)](agentName)
}
