import { db, schema } from "@replyra/db"
import { QUEUE, getQueue, reminderPayload } from "@replyra/queues"
import { and, asc, eq, gte } from "drizzle-orm"
import { Elysia, t } from "elysia"
import { requireUserWorkspace } from "../../services/workspace"
import { authPlugin } from "../auth/plugin"

/**
 * Напоминания клиентам: «забрать заказ», «скидка сгорает завтра».
 *
 * Создание ставит отложенную задачу (delay = sendAt − сейчас); отмена снимает
 * статус в базе — сама задача, если проснётся позже, увидит «не pending» и
 * выйдет. Список: ближайшие активные + недавние отправленные.
 */
export const remindersModule = new Elysia({ prefix: "/reminders", tags: ["reminders"] })
  .use(authPlugin)
  .get(
    "/",
    async ({ user }) => {
      const ws = await requireUserWorkspace(user.id)
      const rows = await db
        .select({
          id: schema.reminders.id,
          conversationId: schema.reminders.conversationId,
          text: schema.reminders.text,
          sendAt: schema.reminders.sendAt,
          status: schema.reminders.status,
          repeat: schema.reminders.repeat,
          sentAt: schema.reminders.sentAt,
          contactName: schema.conversations.contactName,
          channel: schema.conversations.channel,
        })
        .from(schema.reminders)
        .innerJoin(
          schema.conversations,
          eq(schema.conversations.id, schema.reminders.conversationId),
        )
        .where(eq(schema.reminders.workspaceId, ws.id))
        .orderBy(asc(schema.reminders.sendAt))
        .limit(100)
      return rows.map((r) => ({
        ...r,
        sendAt: r.sendAt.toISOString(),
        sentAt: r.sentAt?.toISOString() ?? null,
      }))
    },
    { auth: true },
  )
  .post(
    "/",
    async ({ user, body }) => {
      const ws = await requireUserWorkspace(user.id)
      const sendAt = new Date(body.sendAt)
      if (Number.isNaN(sendAt.getTime())) return { error: "bad_time" }
      if (sendAt.getTime() < Date.now() - 60_000) return { error: "in_the_past" }
      // Диалог должен принадлежать воркспейсу: чужой id → 404.
      const [conv] = await db
        .select({ id: schema.conversations.id })
        .from(schema.conversations)
        .where(
          and(
            eq(schema.conversations.id, body.conversationId),
            eq(schema.conversations.workspaceId, ws.id),
          ),
        )
        .limit(1)
      if (!conv) {
        return { error: "conversation_not_found" }
      }
      const [row] = await db
        .insert(schema.reminders)
        .values({
          workspaceId: ws.id,
          conversationId: body.conversationId,
          text: body.text.trim(),
          sendAt,
          repeat: body.repeat ?? null,
        })
        .returning()
      const delay = Math.max(0, sendAt.getTime() - Date.now())
      await getQueue(QUEUE.reminders).add(
        "reminder",
        reminderPayload.parse({ reminderId: row.id }),
        {
          jobId: `reminder-sched-${row.id}`,
          delay,
          removeOnComplete: { age: 3600 },
        },
      )
      return { id: row.id, sendAt: row.sendAt.toISOString(), text: row.text, repeat: row.repeat }
    },
    {
      auth: true,
      body: t.Object({
        conversationId: t.String(),
        text: t.String({ minLength: 2, maxLength: 2000 }),
        sendAt: t.String(),
        repeat: t.Optional(
          t.Union([t.Literal("daily"), t.Literal("weekly"), t.Literal("monthly")]),
        ),
      }),
    },
  )
  .delete(
    "/:id",
    async ({ user, params, set }) => {
      const ws = await requireUserWorkspace(user.id)
      const updated = await db
        .update(schema.reminders)
        .set({ status: "cancelled" })
        .where(
          and(
            eq(schema.reminders.id, params.id),
            eq(schema.reminders.workspaceId, ws.id),
            eq(schema.reminders.status, "pending"),
          ),
        )
        .returning({ id: schema.reminders.id })
      if (updated.length === 0) {
        set.status = 404
        return { error: "not_found" }
      }
      return { ok: true }
    },
    { auth: true, params: t.Object({ id: t.String() }) },
  )
