import { type Job, Worker } from "bullmq";
import { eq } from "drizzle-orm";
import { db, schema } from "@replyra/db";
import { telegramOutboundPayload } from "@replyra/queues";
import { decryptSecret } from "@replyra/shared";
import { Bot, GrammyError } from "grammy";

/**
 * Outbound processor factory. Needs a reference to its own Worker to call
 * `rateLimit()` on a Telegram 429, so we pass a getter (closed over in
 * index.ts). On 429 the job is re-queued without consuming an attempt.
 */
export function makeOutboundProcessor(getWorker: () => Worker) {
  return async function processTelegramOutbound(
    job: Job,
  ): Promise<{ ok: true }> {
    const d = telegramOutboundPayload.parse(job.data);
    const sendKey = `tg-out:${job.id}`;

    // sendMessage is not idempotent on Telegram's side. The ledger row written
    // after a successful send makes a retried job (e.g. worker crashed or lost
    // its lock post-send) a no-op instead of a duplicate chat message. Residual
    // window: a crash between Telegram's ack and the insert below can still
    // resend once — unavoidable without provider-side idempotency keys.
    const [already] = await db
      .select({ jobId: schema.telegramOutboundSends.jobId })
      .from(schema.telegramOutboundSends)
      .where(eq(schema.telegramOutboundSends.jobId, sendKey))
      .limit(1);
    if (already) return { ok: true };

    const [rec] = await db
      .select()
      .from(schema.telegramBots)
      .where(eq(schema.telegramBots.id, d.botId))
      .limit(1);
    if (!rec) return { ok: true };

    const bot = new Bot(decryptSecret(rec.botTokenEncrypted));
    try {
      await bot.api.sendMessage(d.chatId, d.text);
    } catch (e) {
      if (e instanceof GrammyError && e.error_code === 429) {
        const retryMs = (e.parameters?.retry_after ?? 1) * 1000;
        await getWorker().rateLimit(retryMs);
        throw Worker.RateLimitError();
      }
      throw e;
    }

    await db
      .insert(schema.telegramOutboundSends)
      .values({ jobId: sendKey, conversationId: d.conversationId })
      .onConflictDoNothing();
    return { ok: true };
  };
}
