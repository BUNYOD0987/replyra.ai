import { createHmac } from "node:crypto"
import { db, schema } from "@replyra/db"
import { ORDER_STATUSES } from "@replyra/db/schema"
import { decryptSecret } from "@replyra/shared"
import { and, eq } from "drizzle-orm"
import { Elysia, t } from "elysia"
import { getConversation, listConversations } from "../../services/conversations"
import { OperatorError, resumeAgent, sendOperatorReply } from "../../services/operator"
import { listOrders, setOrderStatus } from "../../services/orders"

/**
 * Telegram Mini App — кабинет владельца внутри бота его магазина.
 *
 * Бот магазина открывает вэб-вью (кнопка меню) на /miniapp?bot=<id>;
 * Telegram передаёт подписанный initData, мы проверяем HMAC по токену бота
 * и получаем воркспейс. Дальше те же операции, что в кабинете: заказы и
 * диалоги. Вт идентификация stateless — подпись проверяется на каждый запрос,
 * сессий не заводим.
 *
 * Безопасность: подписьTelegram не подделать без токена бота; auth_date не
 * старше суток, чтобы перехваченный initData не жил вечно. botId в URL —
 * случайный UUID, сам по себе доступа не даёт: без верной подписи ничего
 * не откроется.
 */

/** Проверка подписи initData (документация Telegram Web Apps). */
export function verifyInitData(initData: string, botToken: string): { userId: number } | null {
  const params = new URLSearchParams(initData)
  const hash = params.get("hash")
  if (!hash) return null
  params.delete("hash")
  params.delete("signature")
  const dataCheckString = [...params.entries()]
    .map(([k, v]) => `${k}=${v}`)
    .sort()
    .join("\n")
  const secret = createHmac("sha256", "WebAppData").update(botToken).digest()
  const computed = createHmac("sha256", secret).update(dataCheckString).digest("hex")
  if (computed !== hash) return null

  const authDate = Number(params.get("auth_date") ?? 0) * 1000
  if (!authDate || Date.now() - authDate > 24 * 60 * 60 * 1000) return null

  let userId = 0
  try {
    userId = JSON.parse(params.get("user") ?? "{}").id ?? 0
  } catch {
    return null
  }
  return userId ? { userId } : null
}

/** auth по заголовку X-Init-Data + ?bot=. Возвращает воркспейс или null. */
export async function miniAppAuth(
  botId: string,
  initData: string | undefined,
): Promise<{ workspaceId: string } | null> {
  if (!initData || !botId) return null
  const [bot] = await db
    .select({
      workspaceId: schema.telegramBots.workspaceId,
      token: schema.telegramBots.botTokenEncrypted,
    })
    .from(schema.telegramBots)
    .where(eq(schema.telegramBots.id, botId))
    .limit(1)
  if (!bot) return null
  return verifyInitData(initData, decryptSecret(bot.token))
    ? { workspaceId: bot.workspaceId }
    : null
}

const AUTH_HEADERS = t.Object({
  "x-init-data": t.String({ minLength: 10 }),
})

/** Ошибка формата Telegram (используют SDK интеграторов в качестве ориентира). */
function miniError(status: 401 | 400 | 404, message: string) {
  return Response.json({ error: message }, { status })
}

export const miniAppModule = new Elysia({ prefix: "/miniapp", tags: ["miniapp"] })
  // GET /miniapp/orders — заказы воркспейса.
  .get(
    "/orders",
    async ({ query, headers, set }) => {
      const auth = await miniAppAuth(query.bot, headers["x-init-data"])
      if (!auth) return miniError(401, "Подпись Telegram недействительна")
      const rows = await listOrders(auth.workspaceId)
      return rows.slice(0, 50).map((o) => ({
        id: o.id,
        items: o.items,
        customerName: o.customerName,
        phone: o.phone,
        address: o.address,
        comment: o.comment,
        status: o.status,
        createdAt: o.createdAt,
      }))
    },
    {
      query: t.Object({ bot: t.String({ minLength: 8 }) }),
      headers: AUTH_HEADERS,
    },
  )
  // POST /miniapp/orders/status — сменить статус заказа.
  .post(
    "/orders/status",
    async ({ query, headers, body, set }) => {
      const auth = await miniAppAuth(query.bot, headers["x-init-data"])
      if (!auth) return miniError(401, "Подпись Telegram недействительна")
      const row = await setOrderStatus(auth.workspaceId, body.id, body.status)
      if (!row) return miniError(404, "Заказ не найден")
      return { ok: true, status: row.status }
    },
    {
      query: t.Object({ bot: t.String({ minLength: 8 }) }),
      headers: AUTH_HEADERS,
      body: t.Object({ id: t.String(), status: t.Union(ORDER_STATUSES.map((s) => t.Literal(s))) }),
    },
  )
  // GET /miniapp/conversations — последние диалоги.
  .get(
    "/conversations",
    async ({ query, headers, set }) => {
      const auth = await miniAppAuth(query.bot, headers["x-init-data"])
      if (!auth) return miniError(401, "Подпись Telegram недействительна")
      const rows = await listConversations(auth.workspaceId, 30, 0, {})
      return rows.map((c) => ({
        id: c.id,
        contact: c.contactName ?? "—",
        channel: c.channel,
        closed: c.closed,
        messages: c.messageCount,
        lastMessage: c.lastMessage,
        lastMessageAt: c.lastMessageAt,
      }))
    },
    {
      query: t.Object({ bot: t.String({ minLength: 8 }) }),
      headers: AUTH_HEADERS,
    },
  )
  // GET /miniapp/conversations/:id — переписка диалога.
  .get(
    "/conversations/:id",
    async ({ query, headers, params, set }) => {
      const auth = await miniAppAuth(query.bot, headers["x-init-data"])
      if (!auth) return miniError(401, "Подпись Telegram недействительна")
      const conv = await getConversation(auth.workspaceId, params.id)
      if (!conv) return miniError(404, "Диалог не найден")
      return {
        id: conv.conversation.id,
        contact: conv.conversation.contactName,
        channel: conv.conversation.channel,
        closed: conv.conversation.closed,
        messages: conv.messages.map((m) => ({
          role: m.role,
          operator: m.operator,
          text: m.text,
          at: m.createdAt,
        })),
      }
    },
    {
      query: t.Object({ bot: t.String({ minLength: 8 }) }),
      headers: AUTH_HEADERS,
      params: t.Object({ id: t.String() }),
    },
  )
  // POST /miniapp/conversations/:id/reply — ответить клиенту вручную
  // (диалог переходит в режим захвата, как из кабинета).
  .post(
    "/conversations/:id/reply",
    async ({ query, headers, params, body, set }) => {
      const auth = await miniAppAuth(query.bot, headers["x-init-data"])
      if (!auth) return miniError(401, "Подпись Telegram недействительна")
      const text = body.text.trim()
      if (!text) return miniError(400, "Пустой текст")
      try {
        await sendOperatorReply(auth.workspaceId, params.id, text)
      } catch (e) {
        if (e instanceof OperatorError) {
          return miniError(
            400,
            e.code === "conversation_not_found"
              ? "Диалог не найден"
              : "Канал недоступен для ответа",
          )
        }
        throw e
      }
      return { ok: true }
    },
    {
      query: t.Object({ bot: t.String({ minLength: 8 }) }),
      headers: AUTH_HEADERS,
      params: t.Object({ id: t.String() }),
      body: t.Object({ text: t.String({ maxLength: 4000 }) }),
    },
  )
  // POST /miniapp/conversations/:id/resume — вернуть диалог агенту.
  .post(
    "/conversations/:id/resume",
    async ({ query, headers, params, set }) => {
      const auth = await miniAppAuth(query.bot, headers["x-init-data"])
      if (!auth) return miniError(401, "Подпись Telegram недействительна")
      try {
        await resumeAgent(auth.workspaceId, params.id)
      } catch (e) {
        if (e instanceof OperatorError) return miniError(400, "Диалог не найден")
        throw e
      }
      return { ok: true }
    },
    {
      query: t.Object({ bot: t.String({ minLength: 8 }) }),
      headers: AUTH_HEADERS,
      params: t.Object({ id: t.String() }),
    },
  )
