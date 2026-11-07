export type TelegramCarrier = "bot" | "account" | "business"

/**
 * Носитель диалога по задаче. Бизнес-чат приходит через того же бота, но это
 * другой разговор: клиент писал в аккаунт магазина, а не боту, и chat.id у
 * обоих — его user id. Без отдельного носителя переписки склеились бы.
 */
export function telegramCarrierOf(d: {
  botId?: string
  businessConnectionId?: string
}): TelegramCarrier {
  if (d.businessConnectionId) return "business"
  return d.botId ? "bot" : "account"
}
