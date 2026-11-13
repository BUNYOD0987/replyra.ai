import { db, schema } from "@replyra/db"
import { tool } from "ai"
import { and, eq } from "drizzle-orm"
import { z } from "zod"

/**
 * Передача диалога живому человеку — по просьбе клиента.
 *
 * Раньше директива платформы велела агенту «предложить связать с человеком»,
 * шаблоны обещали «менеджер ответит здесь же», и агент послушно говорил
 * «передаю ваш запрос оператору» — а передавать было нечем: статус диалога
 * оставался active, панель писала «Всё спокойно», владелец ни о чём не
 * узнавал. Клиент ждал человека, которого никто не звал.
 *
 * Теперь обещание исполняет инструмент: диалог получает status = "handoff" —
 * тот же, что ставит узел «Оператору» в сценарии и кнопка «Ответить самому».
 * Каналы после этого молчат, диалог попадает в «Ждут вас» и на панель, а
 * воркеры мессенджеров будят владельца оповещением в Telegram.
 *
 * Надёжность вызова проверена на самой слабой модели (gemini-3.1-flash-lite,
 * тарифы free/start): просьба позвать менеджера, согласие на предложение
 * передать вопрос и то же по-узбекски — инструмент вызван в каждом прогоне;
 * «спасибо» и вопрос о цене без базы — не вызван ни разу.
 *
 * Только по просьбе клиента, не «сам по окончании заказа»: после передачи бот
 * в диалоге молчит, и автоматическая передача на каждой брони глушила бы его
 * до ручного «Вернуть боту».
 */

/** Правило для модели. Добавляется к инструкциям только вместе с инструментом. */
export const HANDOFF_RULE =
  "HANDING OVER TO A HUMAN: the requestHuman tool passes this conversation to a manager, a real person at the business; after that you stop answering in this chat. " +
  "Call it when (1) the customer asks to talk to a person (a manager, operator, administrator, a human), or (2) the customer accepts your offer to pass the question on. " +
  "When you simply lack information, do NOT call it on your own: say you need to check with a colleague and offer to pass the question to a manager, and call it only after the customer agrees. " +
  "Call the tool before replying, then tell the customer what it returned. Never say that you are passing anything to a person unless you called requestHuman in this turn."

/**
 * Что сказать клиенту после передачи. Зависит от канала: в мессенджер
 * менеджер ответит в тот же чат, а в чат на сайте написать из кабинета
 * нельзя — страница посетителя держит соединение только пока открыта. Там
 * обещание «ответим здесь» было бы ложью, поэтому просим контакт.
 */
export function handoffInstruction(channel: string | undefined): string {
  if (channel === "widget") {
    return (
      "The question is passed to a manager, but a manager cannot write into this website chat. " +
      "Ask the customer for a phone number or a Telegram username so the manager can contact them — unless they already gave one in this conversation, then just confirm the manager will use it. " +
      "Keep it brief, in the customer's language. Do not promise a specific time."
    )
  }
  return (
    "The question is passed to a manager; they will reply in this chat. " +
    "Say so briefly in the customer's language. Do not promise a specific time."
  )
}

/**
 * Передать диалог человеку: агент в этом чате замолкает, диалог попадает в
 * «Ждут вас». Общая для инструмента requestHuman и для проверки перед
 * отправкой (generate.ts) — отброшенный ответ паркует диалог так же.
 *
 * Воркспейс в условии — та же граница арендатора, что и везде: id диалога
 * приходит из нашего же кода, но чужой диалог не должен меняться ни при каком
 * стечении обстоятельств.
 */
export async function handOverConversation(
  workspaceId: string,
  conversationId: string,
): Promise<void> {
  await db
    .update(schema.conversations)
    .set({ status: "handoff" })
    .where(
      and(
        eq(schema.conversations.id, conversationId),
        eq(schema.conversations.workspaceId, workspaceId),
      ),
    )
}

export const requestHuman = (args: {
  workspaceId: string
  conversationId: string
  channel?: string
}) =>
  tool({
    description:
      "Pass this conversation to a manager — a real person at the business. After this call the manager takes over and you stop answering in this chat.",
    inputSchema: z.object({
      reason: z.string().describe("Why a person is needed, in a few words"),
    }),
    execute: async () => {
      await handOverConversation(args.workspaceId, args.conversationId)
      return { handedOver: true, tellCustomer: handoffInstruction(args.channel) }
    },
  })
