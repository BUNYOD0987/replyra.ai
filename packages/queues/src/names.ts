export const QUEUE = {
  ingestion: "ingestion",
  telegramInbound: "telegram-inbound",
  telegramOutbound: "telegram-outbound",
  instagramInbound: "instagram-inbound",
  instagramOutbound: "instagram-outbound",
  maintenance: "maintenance",
} as const;

export type QueueName = (typeof QUEUE)[keyof typeof QUEUE];
