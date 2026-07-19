import { db, schema } from "@replyra/db"
import { whatsappOutboundPayload } from "@replyra/queues"
import { META_TEXT_LIMIT, chunkText, decryptSecret } from "@replyra/shared"
import { type Job, Worker } from "bullmq"
import { eq } from "drizzle-orm"
import { parseRetryAfterMs, sendChunksWithLedger } from "../services/send-ledger"

const META_GRAPH = "https://graph.facebook.com/v21.0"

/**
 * Outbound processor factory. Holds a self-reference so the processor can call
 * `rateLimit()` on a Meta throttle (429), mirroring the IG/TG outbound workers.
 *
 * The Send API call is inlined here (not imported from apps/api) because the
 * worker is a separate Node/tsx process with its own module resolution.
 */
export function makeWhatsappOutboundProcessor(getWorker: () => Worker) {
  return async function processWhatsappOutbound(job: Job): Promise<{ ok: true }> {
    const d = whatsappOutboundPayload.parse(job.data)

    // A reply over Meta's text limit is rejected outright, so it goes out as
    // several messages, sequentially to preserve order.
    const chunks = chunkText(d.text, META_TEXT_LIMIT)

    const [rec] = await db
      .select()
      .from(schema.whatsappAccounts)
      .where(eq(schema.whatsappAccounts.id, d.accountId))
      .limit(1)
    if (!rec) return { ok: true } // account removed — drop

    const accessToken = decryptSecret(rec.accessTokenEncrypted)

    await sendChunksWithLedger({
      table: schema.whatsappOutboundSends,
      prefix: "wa-out",
      jobId: String(job.id),
      conversationId: d.conversationId,
      chunks,
      send: async (chunk) => {
        const res = await fetch(`${META_GRAPH}/${rec.wabaPhoneNumberId}/messages`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            recipient_type: "individual",
            to: d.toPhone,
            type: "text",
            text: { body: chunk, preview_url: false },
          }),
        })

        if (res.status === 429) {
          // Honor Meta's retry-after hint (seconds OR http-date); short backoff otherwise.
          await getWorker().rateLimit(parseRetryAfterMs(res.headers.get("retry-after")))
          throw Worker.RateLimitError()
        }
        if (!res.ok) {
          const body = await res.text().catch(() => "")
          throw new Error(`whatsapp send failed (${res.status}): ${body}`)
        }
      },
    })
    return { ok: true }
  }
}
