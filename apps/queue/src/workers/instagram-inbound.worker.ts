import type { Job } from "bullmq";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@replyra/db";
import { generateAgentReply } from "@replyra/ai";
import {
  getQueue,
  QUEUE,
  instagramInboundPayload,
  type InstagramOutboundPayload,
} from "@replyra/queues";
import {
  loadHistory,
  loadInstagramConversation,
  saveInstagramMessage,
} from "../services/instagram-conversation";
import { syncLeadIfNew } from "../services/crm-sync";

/** Inbound Instagram DM → agent reply → persist → enqueue outbound.
 *  Mirrors telegram-inbound.worker.ts; only the channel + id fields differ. */
export async function processInstagramInbound(job: Job): Promise<{ ok: true }> {
  const d = instagramInboundPayload.parse(job.data);

  const [agent] = await db
    .select()
    .from(schema.agents)
    .where(
      and(
        eq(schema.agents.id, d.agentId),
        eq(schema.agents.workspaceId, d.workspaceId),
      ),
    )
    .limit(1);
  if (!agent) return { ok: true }; // agent removed — drop the message

  const conv = await loadInstagramConversation(
    d.workspaceId,
    d.agentId,
    d.senderId,
    d.senderName,
  );
  await saveInstagramMessage(conv.id, "user", d.text);
  // Best-effort CRM sync (idempotent — fires only on first message).
  await syncLeadIfNew(conv, d.text);

  // Enable the knowledge tool only if the workspace has a ready source.
  const [kb] = await db
    .select({ id: schema.knowledgeSources.id })
    .from(schema.knowledgeSources)
    .where(
      and(
        eq(schema.knowledgeSources.workspaceId, d.workspaceId),
        eq(schema.knowledgeSources.status, "ready"),
      ),
    )
    .limit(1);

  const history = await loadHistory(conv.id);
  const reply = await generateAgentReply(
    {
      model: agent.model ?? undefined,
      systemPrompt:
        agent.systemPrompt ??
        `Siz "${agent.name}" — mijozlarga yordam beruvchi AI-agentsiz. O'zbek tilida javob bering.`,
      temperature: agent.temperature / 100,
      workspaceId: d.workspaceId,
      agentId: d.agentId,
      ragEnabled: Boolean(kb),
    },
    history,
  );

  await saveInstagramMessage(conv.id, "assistant", reply.text, {
    tokensIn: reply.usage.inputTokens,
    tokensOut: reply.usage.outputTokens,
  });
  await db.insert(schema.usageEvents).values({
    workspaceId: d.workspaceId,
    kind: "message",
    qty: reply.usage.inputTokens + reply.usage.outputTokens,
  });

  const out: InstagramOutboundPayload = {
    accountId: d.accountId,
    recipientId: d.senderId,
    conversationId: conv.id,
    text: reply.text,
  };
  await getQueue(QUEUE.instagramOutbound).add("outbound", out);
  return { ok: true };
}
