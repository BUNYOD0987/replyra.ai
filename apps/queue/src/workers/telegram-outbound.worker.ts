import { db, schema } from "@replyra/db"
import { telegramOutboundPayload } from "@replyra/queues"
import { TELEGRAM_TEXT_LIMIT, chunkText, decryptSecret } from "@replyra/shared"
import { type Job, Worker } from "bullmq"
import { eq, inArray } from "drizzle-orm"
import { Bot, GrammyError } from "grammy"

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

    // Ledger key per chunk. Chunk 0 keeps the historical un-suffixed key so
    // jobs enqueued before chunking shipped stay deduped across the deploy.
    const sendKey = (i: number) => (i === 0 ? `tg-out:${job.id}` : `tg-out:${job.id}:${i}`)

    const sent = await db
      .select({ jobId: schema.telegramOutboundSends.jobId })
      .from(schema.telegramOutboundSends)
      .where(
        inArray(
          schema.telegramOutboundSends.jobId,
          chunks.map((_, i) => sendKey(i)),
        ),
      )
    const sentKeys = new Set(sent.map((r) => r.jobId))
    if (sentKeys.size === chunks.length) return { ok: true }

    const [rec] = await db
      .select()
      .from(schema.telegramBots)
      .where(eq(schema.telegramBots.id, d.botId))
      .limit(1)
    if (!rec) return { ok: true }

    const bot = new Bot(decryptSecret(rec.botTokenEncrypted))

    for (const [i, chunk] of chunks.entries()) {
      // sendMessage is not idempotent on Telegram's side. The ledger row
      // written after each successful send makes a retried job (e.g. worker
      // crashed, or a 429 partway through a multi-chunk reply) resume at the
      // first unsent chunk instead of repeating the ones already delivered.
      // Residual window: a crash between Telegram's ack and the insert below
      // can still resend one chunk — unavoidable without provider-side
      // idempotency keys.
      if (sentKeys.has(sendKey(i))) continue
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
      await db
        .insert(schema.telegramOutboundSends)
        .values({ jobId: sendKey(i), conversationId: d.conversationId })
        .onConflictDoNothing()
    }
    return { ok: true }
  }
}
