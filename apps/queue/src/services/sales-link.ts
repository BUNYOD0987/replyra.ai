import { db, schema } from "@replyra/db"
import { getPlan } from "@replyra/shared"
import { and, eq, gt, isNull } from "drizzle-orm"

/**
 * Ссылки бота-продавца: t.me/<бот>?start=<payload>.
 *
 * Telegram присылает их как «/start <payload>». Два вида:
 *   staff_<код> — владелец привязывает свой чат к уведомлениям (код выдала
 *                 консоль разработчика, живёт 30 минут, одноразовый);
 *   req_<id>    — клиент открыл бота из заявки на тариф: запоминаем его чат,
 *                 язык и диалог и сразу подтверждаем заявку — без ИИ.
 *
 * Работает только для бота-продавца. У ботов клиентов платформы свои ссылки и
 * свои смыслы, и чужой payload там — не наше дело.
 */

export const SALES_BOT_USERNAME = (process.env.SALES_BOT_USERNAME ?? "replyra_bot").replace(
  /^@/,
  "",
)

/** «/start <payload>» → payload. Голый /start и любой другой текст → null. */
export function startPayload(text: string): string | null {
  const m = /^\s*\/start(?:@[a-z0-9_]+)?\s+([A-Za-z0-9_-]{1,64})\s*$/i.exec(text)
  return m ? m[1] : null
}

export type SalesLink = { kind: "staff"; code: string } | { kind: "req"; id: string }

export function parseSalesLink(payload: string): SalesLink | null {
  if (payload.startsWith("staff_")) {
    const code = payload.slice("staff_".length)
    return code.length >= 16 ? { kind: "staff", code } : null
  }
  if (payload.startsWith("req_")) {
    const id = payload.slice("req_".length)
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
      ? { kind: "req", id }
      : null
  }
  return null
}

type Lang = "uz" | "ru" | "en"

/** Язык из профиля Telegram; незнакомый — узбекский, основная аудитория. */
export function linkLang(code?: string | null): Lang {
  const c = code?.toLowerCase().split(/[-_]/)[0]
  return c === "ru" || c === "en" ? c : "uz"
}

const PERIOD: Record<Lang, (m: number) => string> = {
  ru: (m) => (m === 1 ? "1 месяц" : m === 3 ? "3 месяца" : "12 месяцев"),
  uz: (m) => `${m} oy`,
  en: (m) => (m === 1 ? "1 month" : `${m} months`),
}

const AMOUNT: Record<Lang, (n: number) => string> = {
  ru: (n) => `${new Intl.NumberFormat("ru-RU").format(n)} сум`,
  uz: (n) => `${new Intl.NumberFormat("ru-RU").format(n)} soʻm`,
  en: (n) => `${new Intl.NumberFormat("en-US").format(n)} soʻm`,
}

export const SALES_TEXT = {
  staffLinked:
    "Готово ✓ Сюда будут приходить уведомления: новые регистрации и заявки на тариф.\nОтключить можно в консоли разработчика.",
  staffExpired:
    "Ссылка устарела или уже использована. Создайте новую в консоли разработчика — она живёт 30 минут.",
  accepted: {
    ru: (plan: string, period: string, amount: string) =>
      `Заявка принята ✓\nТариф ${plan}, ${period} — ${amount}.\nНапишем вам здесь, как оплатить, — обычно в течение дня. После оплаты тариф включится сразу.`,
    uz: (plan: string, period: string, amount: string) =>
      `Ariza qabul qilindi ✓\n${plan} tarifi, ${period} — ${amount}.\nToʻlov qanday qilinishini shu yerda yozamiz — odatda bir kun ichida. Toʻlovdan soʻng tarif darhol yoqiladi.`,
    en: (plan: string, period: string, amount: string) =>
      `Request received ✓\n${plan} plan, ${period} — ${amount}.\nWe'll message you here with how to pay — usually within a day. The plan turns on as soon as it's paid.`,
  },
  done: {
    ru: "Этот тариф уже включён ✓ Его видно в кабинете на странице «Оплата».",
    uz: "Bu tarif allaqachon yoqilgan ✓ Uni kabinetdagi «Toʻlov» sahifasida koʻrish mumkin.",
    en: "This plan is already on ✓ You can see it on the Billing page of your dashboard.",
  },
  cancelled: {
    ru: "Эта заявка закрыта. Если тариф всё ещё нужен — оформите новую в кабинете на странице «Оплата».",
    uz: "Bu ariza yopilgan. Tarif hali ham kerak boʻlsa — kabinetdagi «Toʻlov» sahifasida yangisini rasmiylashtiring.",
    en: "This request is closed. If you still need the plan, create a new one on the Billing page of your dashboard.",
  },
} as const

/** Является ли бот, принявший сообщение, ботом-продавцом. */
export async function isSalesBot(botId: string | undefined): Promise<boolean> {
  if (!botId) return false
  const [bot] = await db
    .select({ username: schema.telegramBots.botUsername })
    .from(schema.telegramBots)
    .where(eq(schema.telegramBots.id, botId))
    .limit(1)
  return bot?.username?.toLowerCase() === SALES_BOT_USERNAME.toLowerCase()
}

const STAFF_LINK_TTL_MS = 30 * 60 * 1000

/**
 * Обработать ссылку и вернуть текст ответа. null — ссылка ничего не значит
 * (заявки нет, чужой чат): тогда отвечаем обычным приветствием.
 */
export async function handleSalesLink(
  link: SalesLink,
  ctx: { chatId: string; languageCode?: string | null; conversationId: string },
): Promise<string | null> {
  if (link.kind === "staff") {
    const [row] = await db
      .select({ id: schema.staffTelegramChats.id })
      .from(schema.staffTelegramChats)
      .where(
        and(
          eq(schema.staffTelegramChats.linkCode, link.code),
          isNull(schema.staffTelegramChats.chatId),
          gt(schema.staffTelegramChats.createdAt, new Date(Date.now() - STAFF_LINK_TTL_MS)),
        ),
      )
      .limit(1)
    if (!row) return SALES_TEXT.staffExpired
    // Чат уникален: повторная привязка того же чата заменяет прежнюю строку,
    // а не падает на ограничении и не шлёт уведомления дважды.
    await db
      .delete(schema.staffTelegramChats)
      .where(eq(schema.staffTelegramChats.chatId, ctx.chatId))
    await db
      .update(schema.staffTelegramChats)
      .set({ chatId: ctx.chatId, linkCode: null, linkedAt: new Date() })
      .where(eq(schema.staffTelegramChats.id, row.id))
    return SALES_TEXT.staffLinked
  }

  const lang = linkLang(ctx.languageCode)
  const [req] = await db
    .select()
    .from(schema.planRequests)
    .where(eq(schema.planRequests.id, link.id))
    .limit(1)
  if (!req) return null
  if (req.status === "done") return SALES_TEXT.done[lang]
  if (req.status === "cancelled") return SALES_TEXT.cancelled[lang]

  // Привязываем первый открывший чат. Ссылку видит только владелец аккаунта,
  // но если она ушла дальше, чужой чат не перехватит «тариф включён».
  if (!req.customerChatId) {
    await db
      .update(schema.planRequests)
      .set({ customerChatId: ctx.chatId, customerLang: lang, conversationId: ctx.conversationId })
      .where(and(eq(schema.planRequests.id, req.id), isNull(schema.planRequests.customerChatId)))
  } else if (req.customerChatId !== ctx.chatId) {
    return null
  }

  const planName = getPlan(req.planId)?.name[lang] ?? req.planId
  return SALES_TEXT.accepted[lang](
    planName,
    PERIOD[lang](req.periodMonths),
    AMOUNT[lang](req.amountUzs),
  )
}
