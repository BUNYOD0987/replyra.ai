import { db, schema } from "@replyra/db"
import { and, eq } from "drizzle-orm"
import { Elysia, t } from "elysia"
import { clampLimit, clampOffset } from "../../lib/query"
import {
  countConversations,
  getConversation,
  listConversations,
  parseLeadFilter,
  setConversationClosed,
} from "../../services/conversations"
import { OperatorError, pauseAgent, resumeAgent, sendOperatorReply } from "../../services/operator"
import { requireUserWorkspace } from "../../services/workspace"
import { authPlugin } from "../auth/plugin"

/**
 * The inbox. Everything the agent has answered, readable by the owner.
 *
 * Until this existed the product recorded every conversation and showed the
 * owner none of them — the page in the app was a hardcoded list of invented
 * customers.
 */
export const conversationsModule = new Elysia({ prefix: "/conversations", tags: ["conversations"] })
  .use(authPlugin)
  .get(
    "/",
    async ({ user, query }) => {
      const ws = await requireUserWorkspace(user.id)
      // offset нужен выгрузке лидов в CSV: страница инбокса берёт первые 200,
      // а файл обязан содержать ВСЕ диалоги — иначе экспорт молча обрезает
      // историю на двухсотом и владелец об этом не узнает.
      return listConversations(ws.id, clampLimit(query.limit, 50, 200), clampOffset(query.offset))
    },
    {
      auth: true,
      query: t.Object({ limit: t.Optional(t.String()), offset: t.Optional(t.String()) }),
    },
  )
  /**
   * Лиды для страницы CRM и выгрузки: те же диалоги, но без песочницы и с
   * фильтрами — источник, агент, период. `total` — сколько всего под
   * фильтром, а не сколько пришло на этой странице.
   */
  .get(
    "/leads",
    async ({ user, query }) => {
      const ws = await requireUserWorkspace(user.id)
      const filter = parseLeadFilter(query)
      const [items, total] = await Promise.all([
        listConversations(
          ws.id,
          clampLimit(query.limit, 50, 200),
          clampOffset(query.offset),
          filter,
        ),
        countConversations(ws.id, filter),
      ])
      return { items, total }
    },
    {
      auth: true,
      query: t.Object({
        channel: t.Optional(t.String()),
        agentId: t.Optional(t.String()),
        days: t.Optional(t.String()),
        limit: t.Optional(t.String()),
        offset: t.Optional(t.String()),
      }),
    },
  )
  .get(
    "/:id",
    async ({ user, params, set }) => {
      const ws = await requireUserWorkspace(user.id)
      const found = await getConversation(ws.id, params.id)
      if (!found) {
        set.status = 404
        return { error: "conversation_not_found" }
      }
      return found
    },
    { auth: true, params: t.Object({ id: t.String() }) },
  )

  /* ── Operator takeover ──────────────────────────────────────── */
  .post(
    "/:id/reply",
    async ({ user, params, body, set }) => {
      const ws = await requireUserWorkspace(user.id)
      try {
        return await sendOperatorReply(ws.id, params.id, body.text.trim())
      } catch (e) {
        set.status = e instanceof OperatorError && e.code === "conversation_not_found" ? 404 : 400
        return { error: e instanceof OperatorError ? e.code : "reply_failed" }
      }
    },
    {
      auth: true,
      params: t.Object({ id: t.String() }),
      body: t.Object({ text: t.String({ minLength: 1, maxLength: 4000 }) }),
    },
  )
  /**
   * Закрыть диалог («вопрос решён») или вернуть в работу. Закрытый уходит из
   * общего списка во вкладку «Закрытые» и сам возвращается, если клиент
   * напишет снова.
   */
  .post(
    "/:id/closed",
    async ({ user, params, body, set }) => {
      const ws = await requireUserWorkspace(user.id)
      const result = await setConversationClosed(ws.id, params.id, body.closed)
      if (!result) {
        set.status = 404
        return { error: "not_found" as const }
      }
      return result
    },
    {
      auth: true,
      params: t.Object({ id: t.String() }),
      body: t.Object({ closed: t.Boolean() }),
    },
  )
  /**
   * Теги диалога («доставка, возврат»): кабинет фильтрует входящие по темам,
   * агент тоже умеет ставить их. Список чистим при каждом сохранении —
   * дубли и пустые теги в разрезе статистики только мешают.
   */
  .post(
    "/:id/tags",
    async ({ user, params, body, set }) => {
      const ws = await requireUserWorkspace(user.id)
      const tags = [
        ...new Set(
          body.tags
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean)
            .slice(0, 12),
        ),
      ].join(", ")
      const updated = await db
        .update(schema.conversations)
        .set({ tags })
        .where(
          and(eq(schema.conversations.id, params.id), eq(schema.conversations.workspaceId, ws.id)),
        )
        .returning({ tags: schema.conversations.tags })
      if (updated.length === 0) {
        set.status = 404
        return { error: "not_found" as const }
      }
      return { tags: updated[0].tags }
    },
    {
      auth: true,
      params: t.Object({ id: t.String() }),
      body: t.Object({ tags: t.String({ maxLength: 300 }) }),
    },
  )
  .post(
    "/:id/agent",
    async ({ user, params, body, set }) => {
      const ws = await requireUserWorkspace(user.id)
      try {
        // await обязателен: без него промис возвращается ИЗ try, и отказ
        // («диалог не найден») летит мимо этого catch — клиент получал 500
        // вместо 404, а кабинет показывал общую ошибку вместо понятной.
        return await (body.enabled ? resumeAgent(ws.id, params.id) : pauseAgent(ws.id, params.id))
      } catch (e) {
        set.status = 404
        return { error: e instanceof OperatorError ? e.code : "not_found" }
      }
    },
    {
      auth: true,
      params: t.Object({ id: t.String() }),
      body: t.Object({ enabled: t.Boolean() }),
    },
  )
