export const QUEUE = {
  ingestion: "ingestion",
  telegramInbound: "telegram-inbound",
  telegramOutbound: "telegram-outbound",
  maintenance: "maintenance",
} as const;

export type QueueName = (typeof QUEUE)[keyof typeof QUEUE];
