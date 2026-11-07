import { db, schema } from "@replyra/db"
import { instagramOutboundPayload } from "@replyra/queues"
import { META_TEXT_LIMIT, chunkText, decryptSecret } from "@replyra/shared"
import { type Job, Worker } from "bullmq"
import { eq } from "drizzle-orm"
import { parseRetryAfterMs, sendChunksWithLedger } from "../services/send-ledger"

const GRAPH = "https://graph.facebook.com/v21.0"
/** Аккаунты, подключённые входом через Instagram (без страницы Facebook). */
const IG_GRAPH = "https://graph.instagram.com/v25.0"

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

    // The account row holds the IG user id (the "from" id) + encrypted token.
    const [rec] = await db
      .select()
      .from(schema.instagramAccounts)
      .where(eq(schema.instagramAccounts.id, d.accountId))
      .limit(1)
    if (!rec) return { ok: true } // account removed — drop

    const accessToken = decryptSecret(rec.accessTokenEncrypted)

    await sendChunksWithLedger({
      table: schema.instagramOutboundSends,
      prefix: "ig-out",
      jobId: String(job.id),
      conversationId: d.conversationId,
      chunks,
      send: async (chunk) => {
        // Вход через Facebook: POST graph.facebook.com/{ig-user-id}/messages
        // с Page-токеном. Вход через Instagram (страницы нет): тот же Send API
        // на graph.instagram.com, токен пользователя — в заголовке.
        // Ответ на комментарий — публично, под ним же: POST /{comment-id}/replies.
        const res = d.commentId
          ? await fetch(`${rec.pageId ? GRAPH : IG_GRAPH}/${d.commentId}/replies`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${accessToken}`,
              },
              body: JSON.stringify({ message: chunk }),
            })
          : rec.pageId
            ? await fetch(`${GRAPH}/${rec.igUserId}/messages`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  recipient: { id: d.recipientId },
                  message: { text: chunk },
                  messaging_type: "RESPONSE",
                  access_token: accessToken,
                }),
              })
            : await fetch(`${IG_GRAPH}/me/messages`, {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  Authorization: `Bearer ${accessToken}`,
                },
                body: JSON.stringify({
                  recipient: { id: d.recipientId },
                  message: { text: chunk },
                }),
              })

        if (res.status === 429) {
          // Honor Meta's retry-after hint (seconds OR http-date); short backoff otherwise.
          await getWorker().rateLimit(parseRetryAfterMs(res.headers.get("retry-after")))
          throw Worker.RateLimitError()
        }
        if (!res.ok) {
          // Surface the Graph API error body for diagnostics, then let BullMQ retry.
          const body = await res.text().catch(() => "")
          throw new Error(`instagram send failed (${res.status}): ${body}`)
        }
      },
    })
    return { ok: true }
  }
}
