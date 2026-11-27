import { createHmac, randomBytes } from "node:crypto"
import { db, schema } from "@replyra/db"
import { ORDER_STATUSES } from "@replyra/db/schema"
import { producerConnection } from "@replyra/queues"
import { decryptSecret } from "@replyra/shared"
import { and, eq } from "drizzle-orm"
import { Elysia, t } from "elysia"
import { peerIpOf } from "../../lib/request-limit"
import { getConversation, listConversations } from "../../services/conversations"
import { OperatorError, resumeAgent, sendOperatorReply } from "../../services/operator"
import { listOrders, setOrderStatus } from "../../services/orders"
import { requireUserWorkspace } from "../../services/workspace"
import { authPlugin } from "../auth/plugin"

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

/**
 * Привязка владельца к Telegram и выдача сессии.
 *
 * Мини-апп открывается из бота любым его пользователем, поэтому полный
 * кабинет в Telegram выдаётся по явной привязке: владелец генерирует
 * одноразовый код на сайте (Настройки), вводит его в мини-аппе — и его
 * telegram-id связывается с воркспейсом. После привязки GET /miniapp/session
 * выпекает настоящую better-auth сессию (кука подписана тем же секретом, что
 * ставит сам better-auth) — и в вэб-вью работает весь сайт как есть.
 */
export const miniAppLinkModule = new Elysia({ prefix: "/miniapp", tags: ["miniapp"] })
  .use(authPlugin)
  // POST /miniapp/link-code — из кабинета: одноразовый код на 15 минут.
  .post(
    "/link-code",
    async ({ user }) => {
      const ws = await requireUserWorkspace(user.id)
      // Один живой код на воркспейс: новый перевыпуск перезаписывает срок.
      const code = String(Math.floor(100000 + Math.random() * 900000))
      await db.delete(schema.miniappLinkCodes).where(eq(schema.miniappLinkCodes.workspaceId, ws.id))
      const expiresAt = new Date(Date.now() + 15 * 60 * 1000)
      await db.insert(schema.miniappLinkCodes).values({ code, workspaceId: ws.id, expiresAt })
      return { code, expiresAt }
    },
    { auth: true },
  )

  // POST /miniapp/link — из мини-аппа: ввести код (initData в заголовке).
  .post(
    "/link",
    async ({ request, body, set }) => {
      const botId = new URL(request.url).searchParams.get("bot") ?? ""
      const auth = await miniAppAuth(botId, request.headers.get("x-init-data") ?? undefined)
      if (!auth) return miniError(401, "Подпись Telegram недействительна")

      // Брутфорс 6 цифр: не больше 10 попыток в минуту с одного адреса.
      const ip = peerIpOf(request)
      try {
        const key = `miniapp-link:${Math.floor(Date.now() / 60000)}:${ip}`
        const n = await producerConnection.incr(key)
        if (n === 1) await producerConnection.expire(key, 120)
        if (n > 10) {
          set.status = 429
          return { error: "Слишком много попыток — попробуй через минуту" }
        }
      } catch {
        // Redis лежит — пропускаем счётчик, код всё равно одноразовый.
      }

      const [row] = await db
        .select()
        .from(schema.miniappLinkCodes)
        .where(eq(schema.miniappLinkCodes.code, body.code.trim()))
        .limit(1)
      if (!row || row.expiresAt.getTime() < Date.now()) {
        if (row)
          await db.delete(schema.miniappLinkCodes).where(eq(schema.miniappLinkCodes.code, row.code))
        return miniError(400, "Код не подходит — возьми свежий на сайте")
      }
      await db.delete(schema.miniappLinkCodes).where(eq(schema.miniappLinkCodes.code, row.code))
      if (row.workspaceId !== auth.workspaceId) {
        return miniError(400, "Код от другого бота")
      }
      const parsedInit = new URLSearchParams(request.headers.get("x-init-data") ?? "")
      const tgUserId = String(JSON.parse(parsedInit.get("user") ?? "{}").id ?? "")
      if (!tgUserId) return miniError(401, "Подпись Telegram недействительна")
      await db
        .insert(schema.miniappLinks)
        .values({ telegramUserId: tgUserId, workspaceId: auth.workspaceId })
        .onConflictDoUpdate({
          target: schema.miniappLinks.telegramUserId,
          set: { workspaceId: auth.workspaceId },
        })
      return { ok: true }
    },
    {
      query: t.Object({ bot: t.String({ minLength: 8 }) }),
      headers: AUTH_HEADERS,
      body: t.Object({ code: t.String({ minLength: 4, maxLength: 12 }) }),
    },
  )

  // GET /miniapp/session — привязан? Выпекаем сессию better-auth.
  .get(
    "/session",
    async ({ request, query, set }) => {
      const auth = await miniAppAuth(query.bot, request.headers.get("x-init-data") ?? undefined)
      if (!auth) return miniError(401, "Подпись Telegram недействительна")
      const parsedInit = new URLSearchParams(request.headers.get("x-init-data") ?? "")
      const uid = String(JSON.parse(parsedInit.get("user") ?? "{}").id ?? "")
      if (!uid) return miniError(401, "Подпись Telegram недействительна")

      const [link] = await db
        .select()
        .from(schema.miniappLinks)
        .where(
          and(
            eq(schema.miniappLinks.telegramUserId, uid),
            eq(schema.miniappLinks.workspaceId, auth.workspaceId),
          ),
        )
        .limit(1)
      if (!link) {
        set.status = 403
        return { linked: false }
      }

      // Сессия для владельца воркспейса.
      const [workspace] = await db
        .select({ ownerId: schema.workspaces.ownerId })
        .from(schema.workspaces)
        .where(eq(schema.workspaces.id, auth.workspaceId))
        .limit(1)
      if (!workspace?.ownerId) return miniError(400, "Воркспейс без владельца")

      const token = randomBytes(32).toString("base64url")
      const maxAgeSec = 7 * 24 * 60 * 60
      await db.insert(schema.session).values({
        token,
        userId: workspace.ownerId,
        expiresAt: new Date(Date.now() + maxAgeSec * 1000),
        userAgent: request.headers.get("user-agent") ?? null,
      })

      // Куку подписываем ровно как сам better-auth (better-call): HMAC-SHA256
      // в base64, от токена, секретом BETTER_AUTH_SECRET; весь value
      // URL-кодируется (token.sig, точка не кодируется?). Иначе get-session
      // отвергнет. Имя и домен — как в lib/auth.ts.
      const secret = process.env.BETTER_AUTH_SECRET ?? ""
      const sig = createHmac("sha256", secret).update(token).digest("base64")
      const value = encodeURIComponent(`${token}.${sig}`)
      const secure = (process.env.API_URL ?? "").startsWith("https")
      const name = `${secure ? "__Secure-" : ""}replyra.session_token`
      const attrs = [
        `${name}=${value}`,
        "Path=/",
        "HttpOnly",
        "SameSite=Lax",
        `Max-Age=${maxAgeSec}`,
      ]
      if (secure) attrs.push("Secure")
      if (process.env.COOKIE_DOMAIN) attrs.push(`Domain=${process.env.COOKIE_DOMAIN}`)
      set.headers["set-cookie"] = attrs.join("; ")
      return { linked: true, ok: true }
    },
    {
      query: t.Object({ bot: t.String({ minLength: 8 }) }),
      headers: AUTH_HEADERS,
    },
  )
