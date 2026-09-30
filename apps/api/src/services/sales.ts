import { randomBytes } from "node:crypto"
import { db, schema } from "@replyra/db"
import type { PlanRequest } from "@replyra/db/schema"
import {
  type BillingPeriodMonths,
  PAID_PLANS,
  type PlanId,
  decryptSecret,
  getPlan,
  isBillingPeriod,
  periodPriceUZS,
} from "@replyra/shared"
import { and, desc, eq, isNotNull, isNull, lt, sql } from "drizzle-orm"
import { activateSubscription } from "./billing"

/**
 * Продажа руками — пока онлайн-оплата отложена (PAYMENTS_READY).
 *
 * До этого модуля покупка тарифа шла в шесть шагов и два чата: «Активировать
 * вручную» открывал голого бота без тарифа и аккаунта, отвечал ИИ, давал
 * личный номер владельца, там заново спрашивали email, чтобы найти аккаунт.
 * И ни на одном шаге владелец не получал уведомления — первая живая
 * регистрация пролежала незамеченной шесть дней.
 *
 * Теперь клиент жмёт одну кнопку — заявка уже знает аккаунт, тариф и сумму;
 * владелец получает уведомление в Telegram и включает тариф одной кнопкой в
 * консоли, а бот сам пишет клиенту, что тариф включён.
 *
 * Всё, что уходит в Telegram, — best-effort: сбой отправки не должен ронять ни
 * регистрацию, ни заявку. Уведомление теряется, заявка — нет: она в базе и
 * видна в консоли.
 */

/** Бот, через который идут продажи и уведомления владельцу. */
export const SALES_BOT_USERNAME = (process.env.SALES_BOT_USERNAME ?? "replyra_bot").replace(
  /^@/,
  "",
)

const WEB_URL = process.env.WEB_URL ?? "http://localhost:3000"

/** Ссылка на бота-продавца с параметром /start (Telegram: [A-Za-z0-9_-], ≤64). */
export function salesBotLink(payload: string): string {
  return `https://t.me/${SALES_BOT_USERNAME}?start=${payload}`
}

async function salesBotToken(): Promise<string | null> {
  const [bot] = await db
    .select({ token: schema.telegramBots.botTokenEncrypted })
    .from(schema.telegramBots)
    .where(
      and(
        eq(schema.telegramBots.botUsername, SALES_BOT_USERNAME),
        eq(schema.telegramBots.status, "active"),
      ),
    )
    .limit(1)
  if (!bot) return null
  try {
    return decryptSecret(bot.token)
  } catch {
    return null
  }
}

/** Сообщение в чат от имени бота-продавца. Никогда не бросает. */
export async function sendViaSalesBot(chatId: string, text: string): Promise<boolean> {
  try {
    const token = await salesBotToken()
    if (!token) return false
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // Простой текст, без parse_mode: имя клиента с «_» или «*» ломало бы
      // разметку, и Telegram отклонил бы сообщение целиком.
      body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
      signal: AbortSignal.timeout(8_000),
    })
    const body = (await res.json().catch(() => null)) as { ok?: boolean } | null
    return Boolean(body?.ok)
  } catch {
    return false
  }
}

/** Разослать уведомление во все привязанные чаты владельцев. Никогда не бросает. */
export async function notifyStaff(text: string): Promise<number> {
  try {
    const chats = await db
      .select({ chatId: schema.staffTelegramChats.chatId })
      .from(schema.staffTelegramChats)
      .where(isNotNull(schema.staffTelegramChats.chatId))
    let sent = 0
    for (const { chatId } of chats) {
      if (chatId && (await sendViaSalesBot(chatId, text))) sent++
    }
    return sent
  } catch (e) {
    console.error("[sales] notifyStaff failed:", e)
    return 0
  }
}

const som = (n: number) => `${new Intl.NumberFormat("ru-RU").format(n)} сум`
const periodRu = (m: number) => (m === 1 ? "1 мес." : m === 3 ? "3 мес." : "12 мес.")

/** Уведомление о регистрации — для личного касания, пока человек на сайте. */
export function signupNotice(name: string, email: string): string {
  return [
    "🆕 Новая регистрация",
    `${name} — ${email}`,
    "",
    "Лучший момент написать — сейчас, пока человек в кабинете.",
    `Пользователи: ${WEB_URL}/ru/app/developer`,
  ].join("\n")
}

/* ── Заявки на тариф ─────────────────────────────────────── */

export type CreatePlanRequestResult =
  | { ok: true; request: PlanRequest; telegramUrl: string; reused: boolean }
  | { ok: false; error: "invalid_plan" | "invalid_period" }
  | { ok: false; error: "request_pending"; request: PlanRequest; telegramUrl: string }

/** Ключ advisory-блокировки заявок: первое число — «пространство» этого модуля. */
const PLAN_REQUEST_LOCK = 4217

/**
 * Ожидающая заявка воркспейса — та, которую владелец ещё не включил и не
 * отменил. `q` — транзакция, когда чтение должно идти под её блокировкой.
 */
export async function getPendingPlanRequest(
  workspaceId: string,
  q: Pick<typeof db, "select"> = db,
): Promise<PlanRequest | null> {
  const [row] = await q
    .select()
    .from(schema.planRequests)
    .where(
      and(eq(schema.planRequests.workspaceId, workspaceId), eq(schema.planRequests.status, "new")),
    )
    .orderBy(desc(schema.planRequests.createdAt))
    .limit(1)
  return row ?? null
}

/**
 * Одна ожидающая заявка на воркспейс.
 *
 * Раньше дубли отсекались только по «тот же тариф и период за 30 минут»: после
 * перезагрузки страница заявку не показывала, кнопка снова была активна, и за
 * 25 секунд в plan_requests легли две строки — владельцу два уведомления, в
 * консоли клоны. Теперь, пока заявка не обработана:
 * - тот же тариф и период — возвращаем её же (двойной клик — не ошибка);
 * - другой тариф или период — request_pending: кабинет показывает, какая
 *   заявка уже ждёт, а не плодит вторую.
 */
export async function createPlanRequest(input: {
  workspaceId: string
  userId: string
  userName: string
  userEmail: string
  planId: string
  periodMonths: number
}): Promise<CreatePlanRequestResult> {
  const plan = getPlan(input.planId)
  // Только платные тарифы: Enterprise идёт через разговор, а не через заявку.
  if (!plan || !PAID_PLANS.includes(plan.id as PlanId)) return { ok: false, error: "invalid_plan" }
  if (!isBillingPeriod(input.periodMonths)) return { ok: false, error: "invalid_period" }
  const months = input.periodMonths as BillingPeriodMonths
  const amountUzs = periodPriceUZS(plan, months)

  const outcome = await db.transaction(async (tx) => {
    // Проверка «нет ли уже заявки» и вставка — под блокировкой на воркспейс:
    // два почти одновременных запроса (двойной клик, две вкладки) иначе оба
    // видят пустоту и оба вставляют. Блокировка транзакционная — снимается
    // сама на commit/rollback, миграция и уникальный индекс не нужны.
    await tx.execute(
      sql`select pg_advisory_xact_lock(${PLAN_REQUEST_LOCK}::int, hashtext(${input.workspaceId}))`,
    )
    const pending = await getPendingPlanRequest(input.workspaceId, tx)
    if (pending) return { pending }
    const [created] = await tx
      .insert(schema.planRequests)
      .values({
        workspaceId: input.workspaceId,
        userId: input.userId,
        planId: plan.id,
        periodMonths: months,
        amountUzs,
      })
      .returning()
    return { created }
  })

  if (outcome.pending) {
    const telegramUrl = salesBotLink(`req_${outcome.pending.id}`)
    if (outcome.pending.planId === plan.id && outcome.pending.periodMonths === months) {
      return { ok: true, request: outcome.pending, telegramUrl, reused: true }
    }
    return { ok: false, error: "request_pending", request: outcome.pending, telegramUrl }
  }
  const request = outcome.created

  // Не ждём: заявка уже в базе, а медленный Telegram не должен тормозить кнопку.
  void notifyStaff(
    [
      "💰 Заявка на тариф",
      `${plan.name.ru} · ${periodRu(months)} · ${som(amountUzs)}`,
      `${input.userName} — ${input.userEmail}`,
      "",
      `Включить: ${WEB_URL}/ru/app/developer`,
    ].join("\n"),
  )

  return { ok: true, request, telegramUrl: salesBotLink(`req_${request.id}`), reused: false }
}

export type PlanRequestRow = PlanRequest & {
  userEmail: string | null
  userName: string | null
  workspaceName: string | null
}

/** Заявки для консоли: сначала новые, внутри — свежие сверху. */
export async function listPlanRequests(limit = 50): Promise<PlanRequestRow[]> {
  const rows = await db
    .select({
      request: schema.planRequests,
      userEmail: schema.user.email,
      userName: schema.user.name,
      workspaceName: schema.workspaces.name,
    })
    .from(schema.planRequests)
    .leftJoin(schema.user, eq(schema.user.id, schema.planRequests.userId))
    .leftJoin(schema.workspaces, eq(schema.workspaces.id, schema.planRequests.workspaceId))
    .orderBy(
      sql`case when ${schema.planRequests.status} = 'new' then 0 else 1 end`,
      desc(schema.planRequests.createdAt),
    )
    .limit(limit)
  return rows.map((r) => ({
    ...r.request,
    userEmail: r.userEmail,
    userName: r.userName,
    workspaceName: r.workspaceName,
  }))
}

const ACTIVATED: Record<"uz" | "ru" | "en", (plan: string, until: string) => string> = {
  ru: (p, d) => `Тариф ${p} включён ✓\nОплачен до ${d}. Спасибо, что выбрали Replyra!`,
  uz: (p, d) =>
    `${p} tarifi yoqildi ✓\n${d} gacha toʻlangan. Replyra ni tanlaganingiz uchun rahmat!`,
  en: (p, d) => `Your ${p} plan is on ✓\nPaid through ${d}. Thank you for choosing Replyra!`,
}

function customerLang(raw: string | null): "uz" | "ru" | "en" {
  return raw === "ru" || raw === "en" ? raw : "uz"
}

export type HandlePlanRequestResult =
  | { ok: true; notified: boolean }
  | { ok: false; error: "not_found" | "already_handled" }

/**
 * Включить тариф по заявке. Идёт через activateSubscription — тот же путь,
 * что ручная смена тарифа в консоли: подписка — источник правды для квоты и
 * страницы «Оплата», workspaces.plan — лишь её кеш.
 */
export async function activatePlanRequest(
  id: string,
  actorEmail: string,
): Promise<HandlePlanRequestResult> {
  // Сначала ЗАБИРАЕМ заявку условным UPDATE, как в cancelPlanRequest, и только
  // потом включаем тариф. Раньше было «прочитали статус → включили → пометили»:
  // два параллельных клика (две вкладки консоли, повтор запроса) оба видели
  // new, и тариф включался дважды — с двумя строками в журнале и двумя
  // сообщениями клиенту. Условный UPDATE атомарен: второй получит 0 строк.
  const [req] = await db
    .update(schema.planRequests)
    .set({ status: "done", handledAt: new Date(), handledBy: actorEmail })
    .where(and(eq(schema.planRequests.id, id), eq(schema.planRequests.status, "new")))
    .returning()
  if (!req) {
    const [exists] = await db
      .select({ id: schema.planRequests.id })
      .from(schema.planRequests)
      .where(eq(schema.planRequests.id, id))
      .limit(1)
    return { ok: false, error: exists ? "already_handled" : "not_found" }
  }

  // Воркспейса нет — аккаунт удалён (FK SET NULL); такие заявки
  // deleteUserAccount стирает, но включать тариф некуда в любом случае.
  const workspaceId = req.workspaceId
  if (!workspaceId) {
    await db
      .update(schema.planRequests)
      .set({ status: "new", handledAt: null, handledBy: null })
      .where(eq(schema.planRequests.id, id))
    return { ok: false, error: "not_found" }
  }

  // Тариф не включился — возвращаем заявку в «новые», чтобы её можно было
  // включить повторно, а не потерять с пометкой «сделано».
  let sub: Awaited<ReturnType<typeof activateSubscription>>
  try {
    sub = await activateSubscription(
      workspaceId,
      req.planId as PlanId,
      req.periodMonths as BillingPeriodMonths,
    )
  } catch (e) {
    await db
      .update(schema.planRequests)
      .set({ status: "new", handledAt: null, handledBy: null })
      .where(eq(schema.planRequests.id, id))
    throw e
  }
  await db.insert(schema.auditLogs).values({
    workspaceId,
    actorId: null,
    action: "plan_request.activate",
    payloadJson: JSON.stringify({
      requestId: id,
      plan: req.planId,
      months: req.periodMonths,
      by: actorEmail,
    }),
  })

  let notified = false
  if (req.customerChatId) {
    const lang = customerLang(req.customerLang)
    const planName = getPlan(req.planId)?.name[lang] ?? req.planId
    const until = sub?.periodEnd
      ? new Intl.DateTimeFormat("ru-RU").format(new Date(sub.periodEnd))
      : "—"
    notified = await sendViaSalesBot(req.customerChatId, ACTIVATED[lang](planName, until))
  }
  return { ok: true, notified }
}

export async function cancelPlanRequest(
  id: string,
  actorEmail: string,
): Promise<HandlePlanRequestResult> {
  const [req] = await db
    .update(schema.planRequests)
    .set({ status: "cancelled", handledAt: new Date(), handledBy: actorEmail })
    .where(and(eq(schema.planRequests.id, id), eq(schema.planRequests.status, "new")))
    .returning({
      workspaceId: schema.planRequests.workspaceId,
      planId: schema.planRequests.planId,
      periodMonths: schema.planRequests.periodMonths,
    })
  if (req) {
    // Отмена — такое же решение по деньгам, как включение: в журнал её тоже,
    // иначе по консоли не восстановить, кто отказал клиенту и когда.
    await db.insert(schema.auditLogs).values({
      workspaceId: req.workspaceId,
      actorId: null,
      action: "plan_request.cancel",
      payloadJson: JSON.stringify({
        requestId: id,
        plan: req.planId,
        months: req.periodMonths,
        by: actorEmail,
      }),
    })
    return { ok: true, notified: false }
  }
  const [exists] = await db
    .select({ id: schema.planRequests.id })
    .from(schema.planRequests)
    .where(eq(schema.planRequests.id, id))
    .limit(1)
  return { ok: false, error: exists ? "already_handled" : "not_found" }
}

/* ── Привязка Telegram владельца ─────────────────────────── */

/** Сколько живёт одноразовый код привязки. */
const LINK_TTL_MS = 30 * 60 * 1000

/**
 * Одноразовая ссылка «привязать мой Telegram». Код — 24 символа из base64url:
 * этого хватает против перебора и укладывается в лимит /start (64 символа).
 */
export async function createStaffLink(userId: string): Promise<string> {
  // Протухшие неиспользованные коды убираем заодно — таблица не копит мусор.
  await db
    .delete(schema.staffTelegramChats)
    .where(
      and(
        isNull(schema.staffTelegramChats.chatId),
        lt(schema.staffTelegramChats.createdAt, new Date(Date.now() - LINK_TTL_MS)),
      ),
    )
  const code = randomBytes(18).toString("base64url")
  await db.insert(schema.staffTelegramChats).values({ userId, linkCode: code })
  return salesBotLink(`staff_${code}`)
}

export async function staffLinkedChats(userId: string): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.staffTelegramChats)
    .where(
      and(
        eq(schema.staffTelegramChats.userId, userId),
        isNotNull(schema.staffTelegramChats.chatId),
      ),
    )
  return row?.n ?? 0
}

export async function unlinkStaff(userId: string): Promise<void> {
  await db.delete(schema.staffTelegramChats).where(eq(schema.staffTelegramChats.userId, userId))
}
