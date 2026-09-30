// Общие типы строк для консолей платформы (developer + support-admin).
// Вынесены из AdminPanel, чтобы SupportTab/WorkspacesTab/AdminSupportPanel
// делили один источник истины по форме данных.

// Тарифы для select — прямо ASSIGNABLE_PLANS, а не своя копия списка: копия
// обязана была «совпадать», и select мог предложить то, что API отвергнет.
// Импорт из @replyra/shared/plans, не из корня пакета — там node:dns.
export { ASSIGNABLE_PLANS, type PlanId } from "@replyra/shared/plans"

/** Каналы воркспейса — та же форма, что отдаёт API и таблице, и карточке. */
export type WorkspaceChannels = {
  telegram: boolean
  instagram: boolean
  whatsapp: boolean
  widget: boolean
  bitrix24: boolean
  amocrm: boolean
}

export type WorkspaceDetail = {
  workspace: {
    id: string
    name: string
    plan: string
    createdAt: string
    ownerEmail: string | null
    ownerName: string | null
    /** Нужен, чтобы дёрнуть /admin/users/:id/ban|unban и DELETE. */
    ownerId: string | null
    /** Состояние бана владельца: null в дате — не забанен. */
    ownerBannedAt: string | null
    ownerBanReason: string | null
    /** До какого числа действует тариф; null — бессрочно (или бесплатный). */
    periodEnd: string | null
    /** Тариф выдан из консоли, а не куплен. */
    manual: boolean
  }
  channels: WorkspaceChannels
  agents: Array<{ id: string; name: string; status: string }>
  usage: { usedMessages: number; messageQuota: number }
  recentConversations: Array<{
    id: string
    channel: string
    contactName: string | null
    status: string
    lastMessageAt: string
  }>
  botStatus: {
    ok: boolean
    reason: "owner_banned" | "no_agent" | "no_channel" | "no_activity" | null
  }
}

export type Overview = {
  totals: { users: number; workspaces: number; conversations: number; messages: number }
  byPlan: { plan: string; count: number }[]
  /** Доход по купленным тарифам; выданные из консоли сюда не входят. */
  mrrUZS: number
  /** Воркспейсов на платном тарифе, выданном вручную. */
  manualPaid: number
}

export type Workspace = {
  id: string
  name: string
  plan: string
  createdAt: string
  ownerEmail: string | null
  ownerName: string | null
  agents: number
  conversations: number
  knowledgeSources: number
  usedMessages: number
  messageQuota: number
  /** До какого числа действует тариф; null — бессрочно (или бесплатный). */
  periodEnd: string | null
  /** Тариф выдан из консоли, а не куплен. */
  manual: boolean
  channels: WorkspaceChannels
}

export type Payment = {
  id: string
  provider: string
  amount: number
  status: string
  createdAt: string
  workspaceName: string | null
  ownerEmail: string | null
}

export type AuditEntry = {
  id: string
  action: string
  payloadJson: string | null
  createdAt: string
  actorEmail: string | null
  workspaceName: string | null
}

export type SupportMsg = {
  id: string
  email: string
  text: string
  status: string
  reply: string | null
  createdAt: string
  workspaceName: string | null
}

/** Срок ручной выдачи тарифа: месяцы или null — бессрочно. */
export type PlanPeriod = 1 | 3 | 12 | null

export type PlatformErr = {
  id: string
  source: string
  route: string | null
  message: string
  stack: string | null
  createdAt: string
}

export type CrmConnection = {
  system: "bitrix24" | "amocrm"
  address: string
  status: string
  createdAt: string
  workspaceName: string | null
  ownerEmail: string | null
}
