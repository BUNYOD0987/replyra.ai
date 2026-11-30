export const QUEUE = {
  ingestion: "ingestion",
  telegramInbound: "telegram-inbound",
  telegramOutbound: "telegram-outbound",
  instagramInbound: "instagram-inbound",
  instagramOutbound: "instagram-outbound",
  whatsappInbound: "whatsapp-inbound",
  whatsappOutbound: "whatsapp-outbound",
  workflow: "workflow",
  maintenance: "maintenance",
  reminders: "reminders",
  video: "studio",
} as const

export type QueueName = (typeof QUEUE)[keyof typeof QUEUE]
