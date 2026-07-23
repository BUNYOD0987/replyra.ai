export type BotStatusReason = "no_agent" | "no_channel" | "no_activity" | null

export type BotStatusInput = {
  /** Сколько агентов в статусе "active" (draft/paused не считаются рабочими). */
  activeAgents: number
  /** Подключён хотя бы один канал, куда бот отвечает: TG/IG/WA/виджет. */
  hasMessagingChannel: boolean
  /** Диалогов за последние 14 дней (есть ли входящий трафик). */
  recentConversations: number
}

/**
 * Простой вердикт «почему бот молчит» для карточки поддержки. Порядок причин
 * (первая подходящая и есть ответ): нет включённого агента → нет канала →
 * нет свежих диалогов. Чинишь по порядку сверху вниз.
 */
export function workspaceBotStatus(i: BotStatusInput): {
  ok: boolean
  reason: BotStatusReason
} {
  if (i.activeAgents === 0) return { ok: false, reason: "no_agent" }
  if (!i.hasMessagingChannel) return { ok: false, reason: "no_channel" }
  if (i.recentConversations === 0) return { ok: false, reason: "no_activity" }
  return { ok: true, reason: null }
}
