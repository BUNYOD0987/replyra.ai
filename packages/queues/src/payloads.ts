import { z } from "zod"

export const ingestionPayload = z.object({
  sourceId: z.string(),
  workspaceId: z.string(),
})
export type IngestionPayload = z.infer<typeof ingestionPayload>

export const telegramOutboundPayload = z.object({
  botId: z.string(),
  chatId: z.string(),
  conversationId: z.string(),
  text: z.string(),
})
export type TelegramOutboundPayload = z.infer<typeof telegramOutboundPayload>

export const telegramInboundPayload = z.object({
  botId: z.string(),
  workspaceId: z.string(),
  agentId: z.string(),
  chatId: z.string(),
  text: z.string(),
  contactName: z.string().optional(),
  // Telegram delivers photo/voice/document/... under the same `message` update
  // we subscribe to. Those arrive as kind "unsupported" (with `mediaKind`
  // naming the attachment) so the worker can answer with a fallback rather than
  // dropping the update silently. Defaulted for jobs enqueued before this field
  // existed.
  kind: z.enum(["text", "unsupported"]).default("text"),
  mediaKind: z.string().optional(),
})
export type TelegramInboundPayload = z.infer<typeof telegramInboundPayload>

// ── Instagram (Meta Graph API) ───────────────────────────────────
// Inbound: a customer DM. `senderId` is the IG-scoped id the Send API expects
// back as the recipient. `accountId` routes to the connected IG account row.
export const instagramInboundPayload = z.object({
  accountId: z.string(),
  workspaceId: z.string(),
  agentId: z.string(),
  senderId: z.string(),
  text: z.string(),
  senderName: z.string().optional(),
})
export type InstagramInboundPayload = z.infer<typeof instagramInboundPayload>

export const instagramOutboundPayload = z.object({
  accountId: z.string(),
  recipientId: z.string(),
  conversationId: z.string(),
  text: z.string(),
})
export type InstagramOutboundPayload = z.infer<typeof instagramOutboundPayload>

// ── WhatsApp (Meta Cloud API) ────────────────────────────────────
// Inbound: a customer message. `fromPhone` is the E.164 the Send API expects
// back as `to`. `accountId` routes to the connected WhatsApp number row.
export const whatsappInboundPayload = z.object({
  accountId: z.string(),
  workspaceId: z.string(),
  agentId: z.string(),
  fromPhone: z.string(),
  text: z.string(),
  contactName: z.string().optional(),
})
export type WhatsappInboundPayload = z.infer<typeof whatsappInboundPayload>

export const whatsappOutboundPayload = z.object({
  accountId: z.string(),
  toPhone: z.string(),
  conversationId: z.string(),
  text: z.string(),
})
export type WhatsappOutboundPayload = z.infer<typeof whatsappOutboundPayload>

// ── Workflow runtime ─────────────────────────────────────────────
// Where the run's replies go — everything the matching outbound payload needs
// besides conversationId/text. Built by the inbound worker (which has the
// channel ids in hand) so the workflow engine stays channel-agnostic.
export const workflowTarget = z.discriminatedUnion("channel", [
  z.object({ channel: z.literal("telegram"), botId: z.string(), chatId: z.string() }),
  z.object({ channel: z.literal("instagram"), accountId: z.string(), recipientId: z.string() }),
  z.object({ channel: z.literal("whatsapp"), accountId: z.string(), toPhone: z.string() }),
])
export type WorkflowTarget = z.infer<typeof workflowTarget>

/**
 * One workflow job = one uninterrupted segment of a run. The trigger job
 * starts at the graph's start node; a delay node re-enqueues this same
 * payload as a BullMQ delayed job with `resumeNodeId`/`runId`/`stepBase`
 * carrying the resume state — the run's memory lives in the payload, the DB
 * only logs it.
 */
export const workflowExecutePayload = z.object({
  workflowId: z.string(),
  workspaceId: z.string(),
  agentId: z.string(),
  conversationId: z.string(),
  target: workflowTarget,
  /** Customer message that triggered the run. */
  text: z.string(),
  // ── continuation state (present only on post-delay resume jobs) ──
  runId: z.string().optional(),
  resumeNodeId: z.string().optional(),
  /** Interpolation vars accumulated so far (aiText, apiResponse, …). */
  vars: z.record(z.string(), z.string()).default({}),
  /** Steps executed before this segment — continues the MAX_WORKFLOW_STEPS budget. */
  stepBase: z.number().int().min(0).default(0),
})
export type WorkflowExecutePayload = z.infer<typeof workflowExecutePayload>

// Ping-задача для e2e / health — Фаза 4.
export const maintenancePayload = z.object({
  task: z.string(),
  at: z.number(),
})
export type MaintenancePayload = z.infer<typeof maintenancePayload>
