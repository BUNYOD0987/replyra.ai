import { generateAgentReply } from "@replyra/ai"
import { db, schema } from "@replyra/db"
import {
  QUEUE,
  type WhatsappOutboundPayload,
  getQueue,
  whatsappInboundPayload,
} from "@replyra/queues"
import type { Job } from "bullmq"
import { and, eq } from "drizzle-orm"
import { syncLeadIfNew } from "../services/crm-sync"
import { getWorkspaceModel, isWithinQuota } from "../services/quota"
import {
  loadHistory,
  loadWhatsappConversation,
  saveWhatsappMessage,
} from "../services/whatsapp-conversation"

/** Inbound WhatsApp message → agent reply → persist → enqueue outbound.
 *  Mirrors the telegram/instagram inbound workers; only the channel + id
 *  fields differ. */
export async function processWhatsappInbound(job: Job): Promise<{ ok: true }> {
  const d = whatsappInboundPayload.parse(job.data)

  const [agent] = await db
    .select()
    .from(schema.agents)
    .where(and(eq(schema.agents.id, d.agentId), eq(schema.agents.workspaceId, d.workspaceId)))
    .limit(1)
  if (!agent) return { ok: true } // agent removed — drop the message

  const conv = await loadWhatsappConversation(d.workspaceId, d.agentId, d.fromPhone, d.contactName)
  await saveWhatsappMessage(conv.id, "user", d.text)
  // Best-effort CRM sync (idempotent — fires only on first message).
  await syncLeadIfNew(conv, d.text)

  // Quota gate: stop before the costly AI call if the workspace is over its
  // monthly allowance. The user message is already persisted — only the
  // auto-reply is skipped.
  if (!(await isWithinQuota(d.workspaceId))) return { ok: true }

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
    .limit(1)

  const history = await loadHistory(conv.id)
  const reply = await generateAgentReply(
    {
      model: await getWorkspaceModel(d.workspaceId),
      systemPrompt:
        agent.systemPrompt ??
        `Siz "${agent.name}" — mijozlarga yordam beruvchi AI-agentsiz. O'zbek tilida javob bering.`,
      temperature: agent.temperature / 100,
      workspaceId: d.workspaceId,
      agentId: d.agentId,
      ragEnabled: Boolean(kb),
    },
    history,
  )

  await saveWhatsappMessage(conv.id, "assistant", reply.text, {
    tokensIn: reply.usage.inputTokens,
    tokensOut: reply.usage.outputTokens,
  })
  await db.insert(schema.usageEvents).values({
    workspaceId: d.workspaceId,
    kind: "message",
    // Quota meters by AI reply (1 per message), matching the plan copy
    // ("xabar/oy"). Token totals are kept in messages.tokensIn/tokensOut
    // for cost analytics and are NOT counted against the quota.
    qty: 1,
  })

  const out: WhatsappOutboundPayload = {
    accountId: d.accountId,
    toPhone: d.fromPhone,
    conversationId: conv.id,
    text: reply.text,
  }
  await getQueue(QUEUE.whatsappOutbound).add("outbound", out)
  return { ok: true }
}
