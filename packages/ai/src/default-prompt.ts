/**
 * Дефолтный системный промпт для агента без собственного systemPrompt.
 *
 * Раньше каждый канал зашивал своё «O'zbek tilida javob bering» — агент с
 * language: "ru" отвечал по-узбекски на русские вопросы (поймано аудитом
 * дашборда 2026-07-22), хотя главный клейм лендинга — «отвечает на языке
 * клиента». Правило теперь одно на все каналы: зеркалить язык клиента,
 * а язык агента — запасной, когда язык сообщения непонятен.
 */

const LANGUAGE_NAME: Record<string, string> = {
  uz: "o‘zbek tilida",
  ru: "rus tilida",
  en: "ingliz tilida",
}

/**
 * Детерминированное определение языка последнего сообщения клиента.
 *
 * Мягкой инструкции «отвечай на языке клиента» слабым моделям не хватает:
 * системный промпт написан по-узбекски и перетягивает ответ в узбекский даже
 * на чистый русский вопрос (проверено на проде). Поэтому язык не угадывает
 * модель — его считает код: кириллица против латиницы плюс узбекские маркеры.
 * Вернуть null — тоже ответ: «не знаю» честнее ложной директивы (см. detectLatin).
 *
 * Известный компромисс: узбекская кириллица без ў/қ/ғ/ҳ и частых слов может
 * определиться как русский. Узбекская аудитория пишет в основном латиницей,
 * а цена ошибки — вежливый ответ по-русски, который поймут.
 */
export function detectReplyLanguage(raw: string): "uz" | "ru" | "en" | null {
  // Команды Telegram (/start, /help, /settings@bot) — не сообщение покупателя,
  // языка у них нет. Их латиница уводила определение в последний return "en":
  // «/start» считался английским, в промпт уходило REPLY IN ENGLISH ONLY, и
  // бот встречал узбекскую и русскую аудиторию английским приветствием. А
  // /start отправляет боту вообще каждый новый человек — это первое, что он
  // видит. Срезаем команды и смотрим на то, что человек написал СВОИМИ словами.
  const text = raw.replace(/(^|\s)\/[a-z0-9_]+(@[a-z0-9_]+)?/gi, " ")
  const cyr = (text.match(/[а-яё]/gi) ?? []).length
  const lat = (text.match(/[a-z]/gi) ?? []).length
  if (cyr === 0 && lat === 0) return null
  if (cyr >= lat) {
    if (/[ўқғҳ]/i.test(text)) return "uz"
    if (/\b(сиз|бор(ми)?|йўқ|нарх(лар)?и?|қанча|қандай|бўлади|керак|ишлайсизлар)\b/i.test(text))
      return "uz"
    return "ru"
  }
  return detectLatin(text)
}

/* ── Латиница: узбекский или английский ──────────────────────────
   Раньше узбекский узнавался по двум десяткам слов, а всё прочее латиницей
   объявлялось английским. «Yakshanba kuni ishlaysizlarmi?» получало директиву
   REPLY IN ENGLISH ONLY, и исполнительная модель отвечала узбеку по-английски.

   Теперь каждый язык надо доказать: узбекский — словами, окончаниями и
   буквами, английский — служебными словами. Нет доказательств ни того, ни
   другого («ok», «iPhone 15 Pro», русский транслитом) — директивы нет вовсе:
   в промпте остаётся правило «на языке клиента» и запасной язык агента, и
   модель справляется с этим лучше, чем с ложным приказом. */

// biome-ignore format: словарь удобнее читать строками, а не по слову на строку
const UZ_WORDS = new Set([
  "va", "siz", "sizda", "sizga", "sizlar", "biz", "bizda", "bizga", "men", "menga", "sen", "ha",
  "yoq", "yo'q", "qancha", "qanday", "qayerda", "qachon", "necha", "nechta", "nima", "kim",
  "bormi", "bor", "kerak", "uchun", "bilan", "ish", "narx", "narxi", "narxlar", "kun", "kuni",
  "soat", "ertaga", "bugun", "salom", "assalomu", "alaykum", "rahmat", "iltimos", "kechirasiz",
  "yoki", "emas", "ham", "eng", "arzon", "qimmat", "pul", "orqali", "yetkazib", "berish",
  "bering", "olaman", "olmayman", "qilib", "chegirma", "manzil", "yaqin", "mavjud", "mumkin",
  "kiyim", "buyurtma", "yordam", "javob", "turadi", "ishlaysiz", "shu", "bu", "u",
])

// biome-ignore format: словарь удобнее читать строками, а не по слову на строку
const EN_WORDS = new Set([
  "the", "a", "an", "is", "are", "am", "do", "does", "did", "you", "your", "i", "my", "we", "our",
  "it", "this", "that", "what", "how", "much", "many", "can", "could", "would", "will", "have",
  "has", "to", "of", "in", "on", "for", "with", "and", "or", "not", "no", "yes", "hi", "hello",
  "hey", "please", "thanks", "thank", "price", "cost", "delivery", "deliver", "open", "when",
  "where", "which", "there", "any", "me", "be", "at", "from", "about", "need", "want", "buy",
  "order", "pay", "it's", "i'm", "don't",
])

/** Узбекские окончания, которых в английском почти не бывает: вопросительная
 *  частица -mi, личные формы -ingiz/-imiz, -moqchi, -yapti/-yapman/-yapsiz. */
const UZ_ENDING =
  /(?:.{3,}mi|.{2,}misiz|.{2,}ingiz|.{3,}imiz|moqchi(?:man|miz|siz)?|yap(?:ti|man|siz|miz))$/

function detectLatin(raw: string): "uz" | "en" | null {
  const text = raw
    .replace(/[ʻʼ’‘`´]/g, "'")
    // «5 o'clock» — единственное частое английское слово с «o'» перед буквой.
    .replace(/\bo'clock\b/gi, " ")
  const words = text.match(/[A-Za-z']+/g) ?? []

  let uz = 0
  let en = 0
  for (const w of words) {
    const low = w.toLowerCase().replace(/^'+|'+$/g, "")
    if (!low) continue
    if (EN_WORDS.has(low)) {
      en++
      continue
    }
    if (UZ_WORDS.has(low)) uz++
    else if (UZ_ENDING.test(low)) uz++
    // «q» без «u» после неё — узбекская буква (qayerda, ahmoq). Слова целиком
    // из заглавных пропускаем: FAQ, QR и IQ узбекскими не делаются.
    if (/q(?!u)/.test(low) && w !== w.toUpperCase()) uz++
    // oʻ и gʻ внутри слова (koʻylak, toʻlov, gʻalaba). Английское «'s» после
    // o или g (photo's, dog's) — притяжательный падеж, не узбекская буква.
    if (/[og]'(?!s$)[a-z]/.test(low)) uz += 2
  }

  if (uz === 0 && en === 0) return null
  return uz >= en ? "uz" : "en"
}

/** Директива на языке ответа — сама её формулировка на целевом языке тянет
 * модель сильнее любой мета-инструкции. */
const REPLY_DIRECTIVE: Record<"uz" | "ru" | "en", string> = {
  ru: "СЕЙЧАС ОТВЕЧАЙ ТОЛЬКО ПО-РУССКИ: последнее сообщение клиента написано на русском языке.",
  uz: "HOZIR FAQAT O‘ZBEK TILIDA (lotin yozuvida) JAVOB BER: mijozning oxirgi xabari o‘zbek tilida.",
  en: "REPLY IN ENGLISH ONLY NOW: the customer's last message is in English.",
}

/**
 * Языковой блок: зеркалить язык клиента + жёсткая директива, вычисленная кодом.
 *
 * Вынесен отдельно, потому что нужен НЕ ТОЛЬКО дефолтному промпту. Все шесть
 * каналов собирали системный промпт как `agent.systemPrompt ?? default(...)`,
 * то есть собственный промпт владельца ЗАМЕНЯЛ дефолтный целиком — вместе с
 * определением языка. А оно здесь не для красоты: язык считает код, потому что
 * мягкой инструкции «отвечай на языке клиента» слабым моделям не хватает (см.
 * комментарий к detectReplyLanguage — проверено на проде).
 *
 * Получалось, что многоязычность — главный клейм лендинга — держалась только
 * у агентов БЕЗ своего промпта. Стоило владельцу нажать «Магазин» в форме
 * создания, и агент оставался с одной лишь фразой «Отвечай на языке клиента»
 * посреди русского текста, который сам же перетягивает ответ в русский.
 *
 * Теперь блок добавляется к любому промпту — своему, шаблонному, дефолтному.
 */
export function languageRules(args: {
  language?: string | null
  customerMessage?: string | null
  replyLanguage?: "uz" | "ru" | "en" | null
}): string {
  const fallback = LANGUAGE_NAME[args.language ?? ""] ?? LANGUAGE_NAME.uz
  const detected =
    args.replyLanguage ?? (args.customerMessage ? detectReplyLanguage(args.customerMessage) : null)
  return [
    "MUHIM: har doim mijoz yozgan tilda javob bering (o‘zbekcha — lotin yozuvida). Mijoz tilni almashtirsa — siz ham almashing.",
    `Til aniq bo‘lmasa, ${fallback} javob bering.`,
    detected ? REPLY_DIRECTIVE[detected] : "",
  ]
    .filter(Boolean)
    .join(" ")
}

/**
 * Итоговый системный промпт для одного ответа.
 *
 * Единая точка сборки для всех каналов: собственный промпт владельца — это
 * «кто ты и что делаешь», а языковые правила добавляются всегда и поверх.
 * Раньше каждый канал склеивал это сам, и все шесть делали одинаковую ошибку.
 */
export function composeSystemPrompt(args: {
  /** Промпт владельца (или ноды сценария). Пустой — берём дефолтный. */
  ownPrompt?: string | null
  name: string
  language?: string | null
  extraRules?: string
  customerMessage?: string | null
  /**
   * Язык ответа, когда своих слов у клиента нет (стикер, пересланный рилс):
   * вызывающий берёт его из прошлых сообщений клиента или языка агента. Без
   * директивы слабая модель отвечала по-узбекски — языковой блок написан
   * по-узбекски, — а подпись рилса уводила ответ в английский.
   */
  replyLanguage?: "uz" | "ru" | "en" | null
}): string {
  const own = args.ownPrompt?.trim()
  if (!own) return defaultAgentSystemPrompt(args)
  return [own, args.extraRules ?? "", languageRules(args)].filter(Boolean).join("\n\n")
}

export function defaultAgentSystemPrompt(args: {
  name: string
  language?: string | null
  /** Дополнительные правила канала (например «отвечай только по базе знаний»). */
  extraRules?: string
  /** Последнее сообщение клиента — для детерминированной директивы языка. */
  customerMessage?: string | null
  replyLanguage?: "uz" | "ru" | "en" | null
}): string {
  return [
    `Siz "${args.name}" — O‘zbekistondagi biznes uchun mijozlarga xizmat ko‘rsatuvchi AI-yordamchisiz.`,
    "Samimiy, aniq va qisqa javob bering.",
    "Agar javobni bilmasangiz, buni tan oling va mijozni jonli operatorga ulanishni taklif qiling.",
    args.extraRules ?? "",
    languageRules(args),
  ]
    .filter(Boolean)
    .join(" ")
}
