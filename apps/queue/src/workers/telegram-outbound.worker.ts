import { type Job, Worker } from "bullmq";
import { eq } from "drizzle-orm";
import { db, schema } from "@linza/db";
import { telegramOutboundPayload } from "@linza/queues";
import { decryptSecret } from "@linza/shared";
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
    return { ok: true };
  };
}
