import { db, schema } from "@replyra/db"
import { telegramOutboundPayload } from "@replyra/queues"
import { TELEGRAM_TEXT_LIMIT, chunkText, decryptSecret } from "@replyra/shared"
import { type Job, Worker } from "bullmq"
import { eq } from "drizzle-orm"
import { Bot, GrammyError } from "grammy"
import { sendChunksWithLedger } from "../services/send-ledger"
import { sendAsAccount } from "../services/telegram-userbot"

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
    const chunks = chunkText(d.text, TELEGRAM_TEXT_LIMIT)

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
          await bot.api.sendMessage(d.chatId, chunk)
        } catch (e) {
          if (e instanceof GrammyError && e.error_code === 429) {
            const retryMs = (e.parameters?.retry_after ?? 1) * 1000
            await getWorker().rateLimit(retryMs)
            throw Worker.RateLimitError()
          }
          throw e
        }
      },
    })
    return { ok: true }
  }
}
