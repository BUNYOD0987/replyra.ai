import { db, schema } from "@replyra/db"
import {
  type InstagramInboundPayload,
  type InstagramOutboundPayload,
  QUEUE,
  type TelegramInboundPayload,
  type TelegramOutboundPayload,
  type WhatsappInboundPayload,
  type WhatsappOutboundPayload,
  getQueue,
} from "@replyra/queues"
import { and, desc, eq } from "drizzle-orm"
import { persistMessage } from "./chat"
import { textFromParts } from "./conversations"
import { activeBusinessConnection } from "./telegram-business"

/**
 * Operator takeover — the owner answering a customer by hand, from the inbox.
 *
 * The pieces for this already existed and were unreachable: a workflow
 * `handoff` node could park a conversation and all three inbound workers
 * already stay silent while `status = "handoff"`. What was missing was any way
 * for the human it was handed to actually to say something. So the product
 * could take a conversation away from the AI and then strand it.
 *
 * A manual reply implies takeover: sending one parks the conversation, because
 * an owner typing while the agent also answers is the one outcome nobody
 * wants. Handing it back is an explicit act.
 */

export class OperatorError extends Error {
  constructor(public code: string) {
    super(code)
    this.name = "OperatorError"
  }
}

type Conversation = typeof schema.conversations.$inferSelect

async function loadConversation(workspaceId: string, id: string): Promise<Conversation> {
  const [conv] = await db
    .select()
    .from(schema.conversations)
    .where(and(eq(schema.conversations.id, id), eq(schema.conversations.workspaceId, workspaceId)))
    .limit(1)
  if (!conv) throw new OperatorError("conversation_not_found")
  return conv
}

type Target =
  | {
      channel: "telegram"
      botId?: string
      accountId?: string
      businessConnectionId?: string
      chatId: string
    }
  | { channel: "instagram"; accountId: string; recipientId: string }
  | { channel: "whatsapp"; accountId: string; toPhone: string }

/**
 * Which carrier can reach this conversation's customer.
 *
 * The conversation stores the chat id but not the connection it arrived on, so
 * it is resolved from the agent binding — the same binding the inbound path
 * used. A channel with no live connection is a clear error rather than a
 * message that silently goes nowhere.
 */
async function resolveTarget(conv: Conversation): Promise<Target> {
  const chatId = conv.externalChatId
  if (!chatId) throw new OperatorError("channel_not_reachable")

  if (conv.channel === "telegram") {
    // Отвечаем ТЕМ ЖЕ носителем, каким пришёл вопрос. Раньше носитель
    // угадывался по привязке агента с жёстким приоритетом бота: клиент писал
    // на личный номер владельца, а ответ оператора уходил от имени бота —
    // человек его просто не получал, потому что бота он не открывал.
    const preferAccount = conv.carrier === "account"
    const [bot] = preferAccount
      ? []
      : await db
          .select({ id: schema.telegramBots.id })
          .from(schema.telegramBots)
          .where(
            and(
              eq(schema.telegramBots.workspaceId, conv.workspaceId),
              eq(schema.telegramBots.agentId, conv.agentId),
            ),
          )
          .limit(1)
    const [account] = bot
      ? []
      : await db
          .select({ id: schema.telegramAccounts.id })
          .from(schema.telegramAccounts)
          .where(
            and(
              eq(schema.telegramAccounts.workspaceId, conv.workspaceId),
              eq(schema.telegramAccounts.agentId, conv.agentId),
              eq(schema.telegramAccounts.status, "active"),
            ),
          )
          .limit(1)
    if (!bot && !account) throw new OperatorError("channel_not_reachable")
    // Клиент писал в бизнес-аккаунт — оператор отвечает оттуда же, от имени
    // владельца. Бот без действующего подключения туда не дотянется.
    if (conv.carrier === "business") {
      const conn = bot ? await activeBusinessConnection(bot.id) : null
      if (!bot || !conn) throw new OperatorError("channel_not_reachable")
      return { channel: "telegram", botId: bot.id, businessConnectionId: conn.id, chatId }
    }
    return { channel: "telegram", ...(bot ? { botId: bot.id } : { accountId: account.id }), chatId }
  }

  if (conv.channel === "instagram") {
    const [acc] = await db
      .select({ id: schema.instagramAccounts.id })
      .from(schema.instagramAccounts)
      .where(
        and(
          eq(schema.instagramAccounts.workspaceId, conv.workspaceId),
          eq(schema.instagramAccounts.agentId, conv.agentId),
        ),
      )
      .limit(1)
    if (!acc) throw new OperatorError("channel_not_reachable")
    return { channel: "instagram", accountId: acc.id, recipientId: chatId }
  }

  if (conv.channel === "whatsapp") {
    const [acc] = await db
      .select({ id: schema.whatsappAccounts.id })
      .from(schema.whatsappAccounts)
      .where(
        and(
          eq(schema.whatsappAccounts.workspaceId, conv.workspaceId),
          eq(schema.whatsappAccounts.agentId, conv.agentId),
        ),
      )
      .limit(1)
    if (!acc) throw new OperatorError("channel_not_reachable")
    return { channel: "whatsapp", accountId: acc.id, toPhone: chatId }
  }

  // web / widget: the visitor's browser holds the connection, and there is no
  // way to push into a page the visitor may have closed. Saying so beats
  // accepting the message and dropping it.
  throw new OperatorError("channel_not_reachable")
}

async function dispatch(conv: Conversation, text: string): Promise<void> {
  const target = await resolveTarget(conv)
  if (target.channel === "telegram") {
    const { channel: _, ...carrier } = target
    const payload: TelegramOutboundPayload = { ...carrier, conversationId: conv.id, text }
    await getQueue(QUEUE.telegramOutbound).add("operator", payload)
  } else if (target.channel === "instagram") {
    const { channel: _, ...rest } = target
    const payload: InstagramOutboundPayload = { ...rest, conversationId: conv.id, text }
    await getQueue(QUEUE.instagramOutbound).add("operator", payload)
  } else {
    const { channel: _, ...rest } = target
    const payload: WhatsappOutboundPayload = { ...rest, conversationId: conv.id, text }
    await getQueue(QUEUE.whatsappOutbound).add("operator", payload)
  }
}

/**
 * Сообщения клиента в хвосте переписки, на которые ещё никто не ответил:
 * пришли во время перехвата, а оператор так и не написал. Пусто — если
 * последним говорил бот или оператор.
 */
async function pendingCustomerMessages(
  conversationId: string,
): Promise<{ id: string; text: string } | null> {
  const rows = await db
    .select({
      id: schema.messages.id,
      role: schema.messages.role,
      partsJson: schema.messages.partsJson,
    })
    .from(schema.messages)
    .where(eq(schema.messages.conversationId, conversationId))
    .orderBy(desc(schema.messages.createdAt))
    .limit(10)
  const tail: string[] = []
  for (const m of rows) {
    if (m.role !== "user") break
    tail.unshift(textFromParts(m.partsJson))
  }
  const text = tail.join("\n").trim()
  return text && rows[0] ? { id: rows[0].id, text } : null
}

/**
 * «Вернуть боту» — бот отвечает на то, что клиент написал во время перехвата.
 *
 * Раньше возврат только менял статус: вопрос клиента так и висел без ответа,
 * пока тот не напишет ещё раз, а он ждал ответа и не писал. Задача идёт через
 * обычный входящий воркер канала (квота, бан, сценарии, база знаний — всё то
 * же), с пометкой replay, чтобы сообщение не сохранилось второй раз. jobId по
 * последнему сообщению: двойной клик или «перехватить → вернуть» без новых
 * сообщений не даст второго ответа.
 */
async function replayPending(conv: Conversation): Promise<void> {
  const pending = await pendingCustomerMessages(conv.id)
  if (!pending) return
  const target = await resolveTarget(conv).catch(() => null)
  if (!target) return
  const jobId = `resume-${pending.id}`
  const base = { workspaceId: conv.workspaceId, agentId: conv.agentId, replay: true }

  if (target.channel === "telegram") {
    // Воркер ищет диалог по носителю. Носитель, отличный от записанного в
    // диалоге (старые диалоги без носителя, бот отвязан), завёл бы новую
    // пустую переписку — тогда не отвечаем вовсе.
    const carrier = target.businessConnectionId ? "business" : target.botId ? "bot" : "account"
    if (conv.carrier !== carrier) return
    const payload: TelegramInboundPayload = {
      ...base,
      ...(target.botId ? { botId: target.botId } : { accountId: target.accountId }),
      ...(target.businessConnectionId ? { businessConnectionId: target.businessConnectionId } : {}),
      chatId: target.chatId,
      text: pending.text,
      kind: "text",
      contactName: conv.contactName ?? undefined,
      username: conv.contactUsername ?? undefined,
    }
    await getQueue(QUEUE.telegramInbound).add("inbound", payload, { jobId })
  } else if (target.channel === "instagram") {
    const payload: InstagramInboundPayload = {
      ...base,
      accountId: target.accountId,
      senderId: target.recipientId,
      text: pending.text,
      senderName: conv.contactName ?? undefined,
    }
    await getQueue(QUEUE.instagramInbound).add("inbound", payload, { jobId })
  } else {
    const payload: WhatsappInboundPayload = {
      ...base,
      accountId: target.accountId,
      fromPhone: target.toPhone,
      text: pending.text,
      contactName: conv.contactName ?? undefined,
    }
    await getQueue(QUEUE.whatsappInbound).add("inbound", payload, { jobId })
  }
}

export async function sendOperatorReply(
  workspaceId: string,
  conversationId: string,
  text: string,
): Promise<{ status: string }> {
  const conv = await loadConversation(workspaceId, conversationId)
  await dispatch(conv, text)
  // Recorded as an assistant turn so the customer-facing transcript reads in
  // order, with `operator: true` in the parts so the inbox can show who spoke.
  await persistMessage(conv.id, "assistant", [{ type: "text", text, operator: true }])
  if (conv.status !== "handoff") {
    await db
      .update(schema.conversations)
      .set({ status: "handoff" })
      .where(eq(schema.conversations.id, conv.id))
  }
  return { status: "handoff" }
}

/** Hand the conversation back to the agent. */
export async function resumeAgent(
  workspaceId: string,
  conversationId: string,
): Promise<{ status: string }> {
  const conv = await loadConversation(workspaceId, conversationId)
  await db
    .update(schema.conversations)
    .set({ status: "active" })
    .where(eq(schema.conversations.id, conv.id))
  // Ответ на ожидающее сообщение — дополнение: сбой очереди не должен
  // отменять сам возврат, статус уже сменён.
  await replayPending(conv).catch((e) => console.error("[operator] повтор не поставлен:", e))
  return { status: "active" }
}

/** Park it without saying anything — useful before picking up the phone. */
export async function pauseAgent(
  workspaceId: string,
  conversationId: string,
): Promise<{ status: string }> {
  const conv = await loadConversation(workspaceId, conversationId)
  await db
    .update(schema.conversations)
    .set({ status: "handoff" })
    .where(eq(schema.conversations.id, conv.id))
  return { status: "handoff" }
}
