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

// Ping-задача для e2e / health — Фаза 4.
export const maintenancePayload = z.object({
  task: z.string(),
  at: z.number(),
});
export type MaintenancePayload = z.infer<typeof maintenancePayload>;
