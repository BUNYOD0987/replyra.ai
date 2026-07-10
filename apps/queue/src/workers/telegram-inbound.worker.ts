import type { Job } from "bullmq";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@linza/db";
import { generateAgentReply } from "@linza/ai";
import {
  getQueue,
  QUEUE,
  telegramInboundPayload,
  type TelegramOutboundPayload,
} from "@linza/queues";
import {
  loadHistory,
  loadTelegramConversation,
  saveTelegramMessage,
} from "../services/telegram-conversation";

/** Inbound Telegram message → agent reply → persist → enqueue outbound. */
export async function processTelegramInbound(job: Job): Promise<{ ok: true }> {
  const d = telegramInboundPayload.parse(job.data);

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

  const conv = await loadTelegramConversation(
    d.workspaceId,
    d.agentId,
    d.chatId,
    d.contactName,
  );
  // All writes below are idempotent per BullMQ job: retries after a mid-flight
  // failure (e.g. generateAgentReply throwing) must not duplicate the user
  // message, the assistant message, the usage event, or the outbound job.
  const jobKey = String(job.id);
  await saveTelegramMessage(conv.id, "user", d.text, {
    dedupeKey: `tg-in:${jobKey}:user`,
  });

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

  await saveTelegramMessage(conv.id, "assistant", reply.text, {
    tokensIn: reply.usage.inputTokens,
    tokensOut: reply.usage.outputTokens,
    dedupeKey: `tg-in:${jobKey}:assistant`,
  });
  await db
    .insert(schema.usageEvents)
    .values({
      workspaceId: d.workspaceId,
      kind: "message",
      qty: reply.usage.inputTokens + reply.usage.outputTokens,
      dedupeKey: `tg-in:${jobKey}`,
    })
    .onConflictDoNothing({ target: schema.usageEvents.dedupeKey });

  const out: TelegramOutboundPayload = {
    botId: d.botId,
    chatId: d.chatId,
    conversationId: conv.id,
    text: reply.text,
  };
  // Deterministic jobId: BullMQ ignores an add() whose jobId already exists,
  // so a retried inbound job cannot enqueue a second outbound send. Dash, not
  // colon — BullMQ rejects custom ids containing ":".
  await getQueue(QUEUE.telegramOutbound).add("outbound", out, {
    jobId: `in-${jobKey}`,
  });
  return { ok: true };
}
