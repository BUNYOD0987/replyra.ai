import { db, schema } from "@replyra/db"
import { telegramOutboundPayload } from "@replyra/queues"
import { TELEGRAM_TEXT_LIMIT, chunkText, decryptSecret, stripMarkdown } from "@replyra/shared"
import { DelayedError, type Job, Worker } from "bullmq"
import { eq } from "drizzle-orm"
import { Bot, GrammyError } from "grammy"
import { sendChunksWithLedger } from "../services/send-ledger"
import { sendAsAccount } from "../services/telegram-userbot"

/**
 * Клавиатура под полем ввода. «Оставить номер» — кнопка request_contact:
 * Telegram сам спросит подтверждение и пришлёт номер, вводить руками не надо.
 * Бизнес-чат (ответ от имени владельца) клавиатуры не поддерживает.
 */
export function replyKeyboard(d: {
  contactButton?: string
  removeKeyboard?: boolean
  businessConnectionId?: string
}) {
  if (d.businessConnectionId) return undefined
  if (d.removeKeyboard) return { remove_keyboard: true as const }
  if (d.contactButton) {
    return {
      keyboard: [[{ text: d.contactButton, request_contact: true }]],
      resize_keyboard: true,
      is_persistent: true,
    }
  }
  return undefined
}

/**
 * Outbound processor factory. Needs a reference to its own Worker to call
 * `rateLimit()` on a Telegram 429, so we pass a getter (closed over in
 * index.ts). On 429 the job is re-queued without consuming an attempt.
 */
export function makeOutboundProcessor(getWorker: () => Worker) {
  return async function processTelegramOutbound(job: Job): Promise<{ ok: true }> {
    const d = telegramOutboundPayload.parse(job.data)

    // A reply over Telegram's 4096-char limit is rejected outright, so it goes
    // out as several messages. They are sent sequentially inside this one job:
    // fanning chunks out as separate jobs would let the outbound worker's
    // concurrency deliver them out of order.
    // Мы шлём без parse_mode, поэтому любая разметка доедет до клиента как
    // есть: «*   **Атлас:** 85 000 сум». Правило в системном промпте это и так
    // запрещает, но модели дрейфуют — чистим перед отправкой.
    const chunks = chunkText(stripMarkdown(d.text), TELEGRAM_TEXT_LIMIT)

    // Personal account (MTProto): delivered by the long-lived client the queue
    // process holds. Its own ledger prefix keeps the idempotency keys of the
    // two carriers from ever colliding on a shared job id.
    if (d.accountId) {
      const accountId = d.accountId
      await sendChunksWithLedger({
        table: schema.telegramOutboundSends,
        prefix: "tg-acc-out",
        jobId: String(job.id),
        conversationId: d.conversationId,
        chunks,
        send: (chunk) => sendAsAccount(accountId, d.chatId, chunk),
      })
      return { ok: true }
    }

    const [rec] = await db
      .select()
      .from(schema.telegramBots)
      .where(eq(schema.telegramBots.id, d.botId ?? ""))
      .limit(1)
    if (!rec) {
      // The bot row is gone but a reply for it was already queued — the
      // customer waits for an answer that will never arrive, silently.
      console.warn(
        `[queue] telegram bot row missing — reply dropped. bot=${d.botId} conversation=${d.conversationId}`,
      )
      return { ok: true }
    }

    const bot = new Bot(decryptSecret(rec.botTokenEncrypted))

    await sendChunksWithLedger({
      table: schema.telegramOutboundSends,
      prefix: "tg-out",
      jobId: String(job.id),
      conversationId: d.conversationId,
      chunks,
      send: async (chunk) => {
        try {
          // Бизнес-чат: отвечаем от имени владельца аккаунта, а не от бота.
          // Клавиатура — только под последним куском: Telegram держит ту, что
          // пришла последней, а ранние куски без неё её бы не сбросили, но и
          // смысла цеплять к каждому нет.
          // Inline-кнопки (оценка 👍/👎) и reply-клавиатура — тоже под
          // последним куском: Telegram держит markup последнего сообщения.
          const inlineMarkup =
            chunk === chunks.at(-1) && d.inlineKeyboard
              ? {
                  inline_keyboard: d.inlineKeyboard.map((row) =>
                    row.map((b) => ({ text: b.text, callback_data: b.callbackData })),
                  ),
                }
              : undefined
          const markup = chunk === chunks.at(-1) ? (replyKeyboard(d) ?? inlineMarkup) : inlineMarkup
          const opts = {
            ...(d.businessConnectionId ? { business_connection_id: d.businessConnectionId } : {}),
            ...(markup ? { reply_markup: markup } : {}),
          }
          await bot.api.sendMessage(d.chatId, chunk, Object.keys(opts).length ? opts : undefined)
        } catch (e) {
          if (e instanceof GrammyError && e.error_code === 429) {
            const retryMs = (e.parameters?.retry_after ?? 1) * 1000
            // Ограничение Telegram почти всегда относится к КОНКРЕТНОМУ чату
            // (частые сообщения одному человеку), а rateLimit() тормозит весь
            // воркер: один болтливый диалог задерживал доставку ответов всем
            // клиентам платформы. Короткие паузы (до 30 с) переносим на
            // конкретную задачу, а глобально притормаживаем только при
            // серьёзном ограничении — там оно и правда общее для бота.
            if (retryMs > 30_000) {
              await getWorker().rateLimit(retryMs)
              throw Worker.RateLimitError()
            }
            await job.moveToDelayed(Date.now() + retryMs, job.token)
            throw new DelayedError()
          }
          // Ошибки, которые ретраями не лечатся, и раньше уходили в пять
          // попыток с экспонентой, а потом в тишину:
          //
          // 401 — токен отозван или перевыпущен через @BotFather. Канал мёртв
          //       навсегда, но в кабинете бот светился зелёным «active», и
          //       владелец не знал, что клиенты остались без ответов.
          // 403 — клиент заблокировал бота. Это нормально: он имеет право,
          //       и это не поломка канала.
          // 400 chat not found — чат удалён.
          if (e instanceof GrammyError && e.error_code === 401) {
            await db
              .update(schema.telegramBots)
              .set({ status: "invalid_token" })
              .where(eq(schema.telegramBots.id, d.botId ?? ""))
            console.error(
              `[queue] telegram: токен отозван — бот помечен invalid_token. bot=${d.botId}`,
            )
            return
          }
          if (e instanceof GrammyError && (e.error_code === 403 || e.error_code === 400)) {
            // Владелец отключил бота в «Telegram для бизнеса» или снял право
            // отвечать: апдейт об этом мог потеряться, а кабинет должен
            // показать, что бизнес-чаты остались без ответа.
            if (d.businessConnectionId && /BUSINESS/i.test(e.description)) {
              await db
                .update(schema.telegramBusinessConnections)
                .set({ isEnabled: false, updatedAt: new Date() })
                .where(eq(schema.telegramBusinessConnections.id, d.businessConnectionId))
            }
            console.warn(
              `[queue] telegram: доставка невозможна (${e.error_code} ${e.description}). ` +
                `conversation=${d.conversationId}`,
            )
            return
          }
          throw e
        }
      },
    })
    return { ok: true }
  }
}
