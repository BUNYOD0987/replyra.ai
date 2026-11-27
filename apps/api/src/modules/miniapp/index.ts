import { createHmac, randomBytes } from "node:crypto"
import { db, schema } from "@replyra/db"
import { ORDER_STATUSES } from "@replyra/db/schema"
import { producerConnection } from "@replyra/queues"
import { decryptSecret } from "@replyra/shared"
import { and, eq } from "drizzle-orm"
import { Elysia, t } from "elysia"
import { auth as betterAuthApi } from "../../lib/auth"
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
  // Официальный алгоритм Telegram: secret_key = HMAC_SHA256(bot_token,
  // "WebAppData") — ключ токен бота, сообщение строка. Перепутал порядок
  // однажды — и настоящие подписи Telegram отвергались, а локальный тест
  // (самосогласованный) этого не показал.
  const secret = createHmac("sha256", botToken).update("WebAppData").digest()

  // Строка подписи — все поля кроме hash. Поле signature — для третьей стороны
  // (Ed25519 без токена), и по «все поля» оно остаётся в строке, а по другим
  // трактовкам — исключается вместе с hash. Источники расходятся, поэтому
  // принимаем оба варианта: проход обоих требует токена бота, так что дыры нет.
  function buildDataCheckString(dropSignature: boolean): string {
    const pairs: string[] = []
    for (const [k, v] of params.entries()) {
      if (k === "hash") continue
      if (dropSignature && k === "signature") continue
      pairs.push(`${k}=${v}`)
    }
    return pairs.sort().join("\n")
  }
  const matches = (dcs: string) => createHmac("sha256", secret).update(dcs).digest("hex") === hash
  const hashA = createHmac("sha256", secret).update(buildDataCheckString(false)).digest("hex")
  const hashB = createHmac("sha256", secret).update(buildDataCheckString(true)).digest("hex")
  if (hashA !== hash && hashB !== hash) {
    // Временная диагностика (до победы над подписью): сравнить хэши и увидеть
    // состав полей initData. Ключи полей — не секрет; сами значения не логируем.
    console.error(
      `[miniapp] hash mismatch: computedA=${hashA.slice(0, 10)} computedB=${hashB.slice(0, 10)} received=${hash.slice(0, 10)} fields=${[...params.keys()].join(",")}`,
    )
    return null
  }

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
 * Вход в мини-аппе: email и пароль того же аккаунта, что и на сайте.
 *
 * Мини-апп открывается из бота любым его пользователем, поэтому вход —
 * обычная форма логина: кто знает пароль аккаунта, тот его владелец.
 * Залогинился один раз — кука сессии живёт в вэб-вью неделю, дальше
 * Telegram открывает сайт сразу, без формы.
 *
 * Сессию выпекаем сами (у нас уже есть token сессии от auth.api.signInEmail
 * и алгоритм подписи better-call), чтобы не гонять редиректы через HTTP.
 */
export const miniAppLinkModule = new Elysia({ prefix: "/miniapp", tags: ["miniapp"] })
  // POST /miniapp/login — email+пароль; initData проверяется как всегда.
  .post(
    "/login",
    async ({ request, query, body, set }) => {
      const auth = await miniAppAuth(query.bot, request.headers.get("x-init-data") ?? undefined)
      if (!auth) return miniError(401, "Подпись Telegram недействительна")

      // Брутфорс формы: не больше 5 попыток в минуту с одного адреса.
      try {
        const key = `miniapp-login:${Math.floor(Date.now() / 60000)}:${peerIpOf(request)}`
        const n = await producerConnection.incr(key)
        if (n === 1) await producerConnection.expire(key, 120)
        if (n > 5) {
          set.status = 429
          return { error: "Слишком много попыток — попробуй через минуту" }
        }
      } catch {
        // Redis лежит — пропускаем счётчик.
      }

      let signIn: { user: { id: string }; token: string } | null = null
      try {
        signIn = (await (
          betterAuthApi.api as unknown as {
            signInEmail: (args: {
              body: { email: string; password: string }
              headers?: Headers
            }) => Promise<{ user: { id: string }; session: { token: string } }>
          }
        ).signInEmail({
          body: { email: body.email.trim().toLowerCase(), password: body.password },
          headers: new Headers({ "user-agent": request.headers.get("user-agent") ?? "" }),
        })) as unknown as { user: { id: string }; token: string }
      } catch (e) {
        const message = e instanceof Error ? e.message : ""
        // better-auth кидает APIError с текстом на английском; наружу — общий.
        if (/invalid|password|credentials/i.test(message)) {
          return miniError(401, "Неверный email или пароль")
        }
        throw e
      }
      if (!signIn?.user?.id || !signIn?.token) {
        return miniError(401, "Неверный email или пароль")
      }

      // Куку подписываем ровно как сам better-auth (better-call): HMAC-SHA256
      // в base64 от токена секретом BETTER_AUTH_SECRET, value URL-кодируется.
      // Иначе get-session её отвергнет. Имя и домен — как в lib/auth.ts.
      const secret = process.env.BETTER_AUTH_SECRET ?? ""
      // better-auth уже создал строку сессии; token приходит верхнеуровнево.
      const token = signIn.token
      const sig = createHmac("sha256", secret).update(token).digest("base64")
      const value = encodeURIComponent(`${token}.${sig}`)
      const secure = (process.env.API_URL ?? "").startsWith("https")
      const name = `${secure ? "__Secure-" : ""}replyra.session_token`
      const attrs = [
        `${name}=${value}`,
        "Path=/",
        "HttpOnly",
        "SameSite=Lax",
        `Max-Age=${7 * 24 * 60 * 60}`,
      ]
      if (secure) attrs.push("Secure")
      if (process.env.COOKIE_DOMAIN) attrs.push(`Domain=${process.env.COOKIE_DOMAIN}`)
      set.headers["set-cookie"] = attrs.join("; ")
      return { ok: true, user: { id: signIn.user.id } }
    },
    {
      query: t.Object({ bot: t.String({ minLength: 8 }) }),
      headers: AUTH_HEADERS,
      body: t.Object({
        email: t.String({ maxLength: 200 }),
        password: t.String({ maxLength: 200 }),
      }),
    },
  )
