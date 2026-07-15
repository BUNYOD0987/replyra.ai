import { type Job, Worker } from "bullmq";
import { eq } from "drizzle-orm";
import { db, schema } from "@replyra/db";
import { whatsappOutboundPayload } from "@replyra/queues";
import { decryptSecret } from "@replyra/shared";

const META_GRAPH = "https://graph.facebook.com/v21.0";

/**
 * Outbound processor factory. Holds a self-reference so the processor can call
 * `rateLimit()` on a Meta throttle (429), mirroring the IG/TG outbound workers.
 *
 * The Send API call is inlined here (not imported from apps/api) because the
 * worker is a separate Node/tsx process with its own module resolution.
 */
export function makeWhatsappOutboundProcessor(getWorker: () => Worker) {
  return async function processWhatsappOutbound(
    job: Job,
  ): Promise<{ ok: true }> {
    const d = whatsappOutboundPayload.parse(job.data);

    const [rec] = await db
      .select()
      .from(schema.whatsappAccounts)
      .where(eq(schema.whatsappAccounts.id, d.accountId))
      .limit(1);
    if (!rec) return { ok: true }; // account removed — drop

    const accessToken = decryptSecret(rec.accessTokenEncrypted);
    const res = await fetch(
      `${META_GRAPH}/${rec.wabaPhoneNumberId}/messages`,
      {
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
          text: { body: d.text, preview_url: false },
        }),
      },
    );

    if (res.status === 429) {
      const retryAfter = Number(res.headers.get("retry-after") ?? 2);
      await getWorker().rateLimit(retryAfter * 1000);
      throw Worker.RateLimitError();
    }
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`whatsapp send failed (${res.status}): ${body}`);
    }
    return { ok: true };
  };
}
