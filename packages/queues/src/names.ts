export const QUEUE = {
  ingestion: "ingestion",
  telegramOutbound: "telegram-outbound",
  maintenance: "maintenance",
} as const;

export type QueueName = (typeof QUEUE)[keyof typeof QUEUE];
