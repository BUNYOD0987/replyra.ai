import { db, schema } from "@replyra/db"
import { QUEUE, getQueue, reminderPayload, telegramOutboundPayload } from "@replyra/queues"
import type { Job, Worker } from "bullmq"
import { and, eq } from "drizzle-orm"

/**
 * Отправка напоминания клиенту.
 *
 * Задача ставится с delay = sendAt − сейчас. Воркер перепроверяет строку:
 * напоминание могли отменить, а задача уже сидит в очереди. Носитель —
 * тот же Telegram-бот, что отвечает в этом диалоге: его определяет привязка
 * «агент → бот» диалога (иначе — любой активный бот воркспейса).
 */
export async function processReminder(job: Job): Promise<{ ok: true; sent: boolean }> {
  const { reminderId } = reminderPayload.parse(job.data)

  const [reminder] = await db
    .select()
    .from(schema.reminders)
    .where(eq(schema.reminders.id, reminderId))
    .limit(1)
  if (!reminder || reminder.status !== "pending") {
    // Отменено или уже отправлено — задача застряла только из-за ретрая.
    return { ok: true, sent: false }
  }

  const [conv] = await db
    .select({
      id: schema.conversations.id,
      channel: schema.conversations.channel,
      externalChatId: schema.conversations.externalChatId,
      agentId: schema.conversations.agentId,
    })
    .from(schema.conversations)
    .where(eq(schema.conversations.id, reminder.conversationId))
    .limit(1)
  if (!conv || conv.channel !== "telegram" || !conv.externalChatId) {
    // Диалог удалён или канал не Telegram: напоминание повиснуть не должно.
    await db
      .update(schema.reminders)
      .set({ status: "cancelled" })
      .where(eq(schema.reminders.id, reminderId))
    return { ok: true, sent: false }
  }

  // Носитель: бот, привязанный к агенту диалога, иначе любой активный бот
  // воркспейса — как это делает resolveTarget у операторских ответов.
  const [bound] = await db
    .select({ id: schema.telegramBots.id })
    .from(schema.telegramBots)
    .where(
      and(
        eq(schema.telegramBots.workspaceId, reminder.workspaceId),
        eq(schema.telegramBots.agentId, conv.agentId),
        eq(schema.telegramBots.status, "active"),
      ),
    )
    .limit(1)
  const botId = bound?.id
    ? bound.id
    : (
        await db
          .select({ id: schema.telegramBots.id })
          .from(schema.telegramBots)
          .where(
            and(
              eq(schema.telegramBots.workspaceId, reminder.workspaceId),
              eq(schema.telegramBots.status, "active"),
            ),
          )
          .limit(1)
      )[0]?.id
  if (!botId) {
    await db
      .update(schema.reminders)
      .set({ status: "cancelled" })
      .where(eq(schema.reminders.id, reminderId))
    return { ok: true, sent: false }
  }

  const payload = telegramOutboundPayload.parse({
    botId,
    conversationId: conv.id,
    chatId: conv.externalChatId,
    text: reminder.text,
  })
  // jobId — дедуп на ретраи: напоминание не должно уйти дважды.
  await getQueue(QUEUE.telegramOutbound).add("reminder", payload, {
    jobId: `reminder-out-${reminderId}`,
  })
  await db
    .update(schema.reminders)
    .set({ status: "sent", sentAt: new Date() })
    .where(eq(schema.reminders.id, reminderId))

  // Повторяющееся напоминание: после отправки рождаем следующий такой же ряд
  // (новый id — новый jobId, идемпотентность сохраняется). Отменить можно
  // любой ряд из панели; воркер дальше пойдёт только от status=sent, так что
  // отмена отправленного ряда повтор не глушит — глушит отмена последнего
  // pending.
  if (
    reminder.repeat === "daily" ||
    reminder.repeat === "weekly" ||
    reminder.repeat === "monthly"
  ) {
    const next = nextReminderSendAt(reminder.sendAt, reminder.repeat)
    if (next) {
      const [row] = await db
        .insert(schema.reminders)
        .values({
          workspaceId: reminder.workspaceId,
          conversationId: reminder.conversationId,
          text: reminder.text,
          sendAt: next,
          repeat: reminder.repeat,
        })
        .returning({ id: schema.reminders.id })
      await getQueue(QUEUE.reminders).add(
        "reminder",
        { reminderId: row.id },
        { delay: Math.max(0, next.getTime() - Date.now()), jobId: `reminder-sched-${row.id}` },
      )
    }
  }
  return { ok: true, sent: true }
}

/**
 * Следующий срок повторяющегося напоминания. Месяц — календарный: «1-го»
 * остаётся 1-м. Переполнение (31-е + февраль = 3 марта) клампим на последний
 * день месяца: напоминание «в последний день» лучше «сползло на 3-е».
 */
export function nextReminderSendAt(
  sendAt: Date,
  repeat: "daily" | "weekly" | "monthly",
): Date | null {
  const next = new Date(sendAt)
  if (repeat === "daily") next.setUTCDate(next.getUTCDate() + 1)
  else if (repeat === "weekly") next.setUTCDate(next.getUTCDate() + 7)
  else {
    const day = next.getUTCDate()
    next.setUTCDate(1)
    next.setUTCMonth(next.getUTCMonth() + 1)
    const daysInMonth = new Date(
      Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0),
    ).getUTCDate()
    next.setUTCDate(Math.min(day, daysInMonth))
  }
  return Number.isNaN(next.getTime()) ? null : next
}

/** Регистрация обработчика в общем списке воркеров (см. apps/queue/src/index.ts). */
export function reminderProcessor() {
  return processReminder
}

export type { Worker }
