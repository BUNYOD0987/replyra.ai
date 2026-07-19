import { db, schema } from "@replyra/db"
import { whatsappOutboundPayload } from "@replyra/queues"
import { META_TEXT_LIMIT, chunkText, decryptSecret } from "@replyra/shared"
import { type Job, Worker } from "bullmq"
import { eq, inArray } from "drizzle-orm"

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
    const sendKey = (i: number) => (i === 0 ? `wa-out:${job.id}` : `wa-out:${job.id}:${i}`)

    const sent = await db
      .select({ jobId: schema.whatsappOutboundSends.jobId })
      .from(schema.whatsappOutboundSends)
      .where(
        inArray(
          schema.whatsappOutboundSends.jobId,
          chunks.map((_, i) => sendKey(i)),
        ),
      )
    const sentKeys = new Set(sent.map((r) => r.jobId))
    if (sentKeys.size === chunks.length) return { ok: true }

    const [rec] = await db
      .select()
      .from(schema.whatsappAccounts)
      .where(eq(schema.whatsappAccounts.id, d.accountId))
      .limit(1)
    if (!rec) return { ok: true } // account removed — drop

    const accessToken = decryptSecret(rec.accessTokenEncrypted)

    for (const [i, chunk] of chunks.entries()) {
      // The Send API is not idempotent. The ledger row written after each
      // successful send makes a retried job (crash or 429 partway through a
      // multi-chunk reply) resume at the first unsent chunk instead of
      // repeating the ones already delivered. Residual window: a crash between
      // Meta's ack and the insert below can still resend one chunk.
      if (sentKeys.has(sendKey(i))) continue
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
        const retryAfter = Number(res.headers.get("retry-after") ?? 2)
        await getWorker().rateLimit(retryAfter * 1000)
        throw Worker.RateLimitError()
      }
      if (!res.ok) {
        const body = await res.text().catch(() => "")
        throw new Error(`whatsapp send failed (${res.status}): ${body}`)
      }
      await db
        .insert(schema.whatsappOutboundSends)
        .values({ jobId: sendKey(i), conversationId: d.conversationId })
        .onConflictDoNothing()
    }
    return { ok: true }
  }
}
