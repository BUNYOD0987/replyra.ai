import { db, schema } from "@replyra/db"
import { instagramOutboundPayload } from "@replyra/queues"
import { META_TEXT_LIMIT, chunkText, decryptSecret } from "@replyra/shared"
import { type Job, Worker } from "bullmq"
import { eq, inArray } from "drizzle-orm"

const GRAPH = "https://graph.facebook.com/v21.0"

/**
 * Outbound processor factory. Holds a self-reference so the processor can call
 * `rateLimit()` on a Meta throttle (429), mirroring the Telegram outbound worker.
 */
export function makeInstagramOutboundProcessor(getWorker: () => Worker) {
  return async function processInstagramOutbound(job: Job): Promise<{ ok: true }> {
    const d = instagramOutboundPayload.parse(job.data)

    // A reply over Meta's text limit is rejected outright, so it goes out as
    // several messages, sequentially to preserve order.
    const chunks = chunkText(d.text, META_TEXT_LIMIT)
    const sendKey = (i: number) => (i === 0 ? `ig-out:${job.id}` : `ig-out:${job.id}:${i}`)

    const sent = await db
      .select({ jobId: schema.instagramOutboundSends.jobId })
      .from(schema.instagramOutboundSends)
      .where(
        inArray(
          schema.instagramOutboundSends.jobId,
          chunks.map((_, i) => sendKey(i)),
        ),
      )
    const sentKeys = new Set(sent.map((r) => r.jobId))
    if (sentKeys.size === chunks.length) return { ok: true }

    // The account row holds the IG user id (the "from" id) + encrypted token.
    const [rec] = await db
      .select()
      .from(schema.instagramAccounts)
      .where(eq(schema.instagramAccounts.id, d.accountId))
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
      // Send API: POST /{ig-user-id}/messages
      const res = await fetch(`${GRAPH}/${rec.igUserId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipient: { id: d.recipientId },
          message: { text: chunk },
          messaging_type: "RESPONSE",
          access_token: accessToken,
        }),
      })

      if (res.status === 429) {
        // Honor Meta's retry-after hint if present; otherwise a short backoff.
        const retryAfter = Number(res.headers.get("retry-after") ?? 2)
        await getWorker().rateLimit(retryAfter * 1000)
        throw Worker.RateLimitError()
      }
      if (!res.ok) {
        // Surface the Graph API error body for diagnostics, then let BullMQ retry.
        const body = await res.text().catch(() => "")
        throw new Error(`instagram send failed (${res.status}): ${body}`)
      }
      await db
        .insert(schema.instagramOutboundSends)
        .values({ jobId: sendKey(i), conversationId: d.conversationId })
        .onConflictDoNothing()
    }
    return { ok: true }
  }
}
