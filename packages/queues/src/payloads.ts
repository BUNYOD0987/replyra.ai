import { z } from "zod";

export const ingestionPayload = z.object({
  sourceId: z.string(),
  workspaceId: z.string(),
});
export type IngestionPayload = z.infer<typeof ingestionPayload>;

export const telegramOutboundPayload = z.object({
  botId: z.string(),
  chatId: z.string(),
  conversationId: z.string(),
  text: z.string(),
});
export type TelegramOutboundPayload = z.infer<typeof telegramOutboundPayload>;

export const telegramInboundPayload = z.object({
  botId: z.string(),
  workspaceId: z.string(),
  agentId: z.string(),
  chatId: z.string(),
  text: z.string(),
  contactName: z.string().optional(),
});
export type TelegramInboundPayload = z.infer<typeof telegramInboundPayload>;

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
});
export type InstagramInboundPayload = z.infer<typeof instagramInboundPayload>;

export const instagramOutboundPayload = z.object({
  accountId: z.string(),
  recipientId: z.string(),
  conversationId: z.string(),
  text: z.string(),
});
export type InstagramOutboundPayload = z.infer<typeof instagramOutboundPayload>;

// Ping-задача для e2e / health — Фаза 4.
export const maintenancePayload = z.object({
  task: z.string(),
  at: z.number(),
});
export type MaintenancePayload = z.infer<typeof maintenancePayload>;
