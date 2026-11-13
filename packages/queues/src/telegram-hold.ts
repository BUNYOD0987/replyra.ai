/**
 * Отметка «владелец сам ведёт этот чат»: пока она стоит в Redis, агент молчит.
 *
 * Ставят её двое: API — когда владелец пишет в бизнес-чате, userbot — когда он
 * пишет с личного аккаунта. Читают трое: к ним добавился воркер, который
 * перед ответом на серию сообщений проверяет, не начал ли владелец отвечать
 * сам за время паузы. Раньше у каждого была своя копия формата ключа; три
 * копии — это три места, где они разойдутся.
 *
 * Формат менять нельзя: такие ключи уже лежат в Redis на проде.
 */
export function telegramHoldKey(d: {
  botId?: string
  accountId?: string
  businessConnectionId?: string
  chatId: string
}): string | null {
  if (d.businessConnectionId) return `tg:hold:biz:${d.businessConnectionId}:${d.chatId}`
  if (d.accountId) return `tg:hold:${d.accountId}:${d.chatId}`
  // Обычному боту владелец из своего Telegram не пишет — перехватывать нечем.
  return null
}
