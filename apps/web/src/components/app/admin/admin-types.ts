// Общие типы строк для консолей платформы (developer + support-admin).
// Вынесены из AdminPanel, чтобы SupportTab/WorkspacesTab/AdminSupportPanel
// делили один источник истины по форме данных.

// Порядок совпадает с PlanId в @replyra/shared. Держим плоским списком, чтобы
// select никогда не предложил значение, которое API отвергнет.
// Без легаси-алиаса "start": его нет на странице «Оплата», и назначенный
// вручную он сажал клиента на невидимый ему тариф с квотой 500 сообщений.
// Список должен совпадать с ASSIGNABLE_PLANS в @replyra/shared.
export const PLAN_IDS = ["free", "lite", "pro", "business", "enterprise"] as const
export type PlanId = (typeof PLAN_IDS)[number]

export type WorkspaceDetail = {
  workspace: {
    id: string
    name: string
    plan: PlanId
    createdAt: string
    ownerEmail: string | null
    ownerName: string | null
    /** Нужен, чтобы дёрнуть /admin/users/:id/ban|unban и DELETE. */
    ownerId: string | null
    /** Состояние бана владельца: null в дате — не забанен. */
    ownerBannedAt: string | null
    ownerBanReason: string | null
  }
  channels: {
    telegram: boolean
    instagram: boolean
    whatsapp: boolean
    widget: boolean
    bitrix24: boolean
    amocrm: boolean
  }
  agents: Array<{ id: string; name: string; status: string }>
  usage: { usedMessages: number; messageQuota: number }
  recentConversations: Array<{
    id: string
    channel: string
    contactName: string | null
    status: string
    lastMessageAt: string
  }>
  botStatus: { ok: boolean; reason: "no_agent" | "no_channel" | "no_activity" | null }
}

export type Overview = {
  totals: { users: number; workspaces: number; conversations: number; messages: number }
  byPlan: { plan: string; count: number }[]
  mrrUZS: number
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
  channels: {
    telegram: boolean
    instagram: boolean
    whatsapp: boolean
    bitrix24: boolean
    amocrm: boolean
  }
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
