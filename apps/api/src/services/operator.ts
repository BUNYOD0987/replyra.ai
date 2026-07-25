import { db, schema } from "@replyra/db"
import {
  type InstagramOutboundPayload,
  QUEUE,
  type TelegramOutboundPayload,
  type WhatsappOutboundPayload,
  getQueue,
} from "@replyra/queues"
import { and, eq } from "drizzle-orm"
import { persistMessage } from "./chat"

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

/**
 * Which carrier can reach this conversation's customer.
 *
 * The conversation stores the chat id but not the connection it arrived on, so
 * it is resolved from the agent binding — the same binding the inbound path
 * used. A channel with no live connection is a clear error rather than a
 * message that silently goes nowhere.
 */
async function dispatch(conv: Conversation, text: string): Promise<void> {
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

    const payload: TelegramOutboundPayload = {
      ...(bot ? { botId: bot.id } : { accountId: account.id }),
      chatId,
      conversationId: conv.id,
      text,
    }
    await getQueue(QUEUE.telegramOutbound).add("operator", payload)
    return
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
    const payload: InstagramOutboundPayload = {
      accountId: acc.id,
      recipientId: chatId,
      conversationId: conv.id,
      text,
    }
    await getQueue(QUEUE.instagramOutbound).add("operator", payload)
    return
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
    const payload: WhatsappOutboundPayload = {
      accountId: acc.id,
      toPhone: chatId,
      conversationId: conv.id,
      text,
    }
    await getQueue(QUEUE.whatsappOutbound).add("operator", payload)
    return
  }

  // web / widget: the visitor's browser holds the connection, and there is no
  // way to push into a page the visitor may have closed. Saying so beats
  // accepting the message and dropping it.
  throw new OperatorError("channel_not_reachable")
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
