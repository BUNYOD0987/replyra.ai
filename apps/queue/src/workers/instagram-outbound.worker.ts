import { db, schema } from "@replyra/db"
import { instagramOutboundPayload } from "@replyra/queues"
import { META_TEXT_LIMIT, chunkText, decryptSecret } from "@replyra/shared"
import { type Job, Worker } from "bullmq"
import { eq } from "drizzle-orm"

const GRAPH = "https://graph.facebook.com/v21.0"

/**
 * Outbound processor factory. Holds a self-reference so the processor can call
 * `rateLimit()` on a Meta throttle (429), mirroring the Telegram outbound worker.
 */
export function makeInstagramOutboundProcessor(getWorker: () => Worker) {
  return async function processInstagramOutbound(job: Job): Promise<{ ok: true }> {
    const d = instagramOutboundPayload.parse(job.data)

    // The account row holds the IG user id (the "from" id) + encrypted token.
    const [rec] = await db
      .select()
      .from(schema.instagramAccounts)
      .where(eq(schema.instagramAccounts.id, d.accountId))
      .limit(1)
    if (!rec) return { ok: true } // account removed — drop

    const accessToken = decryptSecret(rec.accessTokenEncrypted)

    // A reply over Meta's text limit is rejected outright, so it goes out as
    // several messages, sequentially to preserve order.
    //
    // Unlike the Telegram worker there is no send ledger for IG, so a retry
    // after a partial failure re-sends the earlier chunks. That is the same
    // duplicate exposure a single un-chunked send already has here; closing it
    // needs an `instagram_outbound_sends` table, tracked separately.
    for (const chunk of chunkText(d.text, META_TEXT_LIMIT)) {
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
    }
    return { ok: true }
  }
}
