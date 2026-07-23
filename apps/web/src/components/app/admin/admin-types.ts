// Общие типы строк для консолей платформы (developer + support-admin).
// Вынесены из AdminPanel, чтобы SupportTab/WorkspacesTab/AdminSupportPanel
// делили один источник истины по форме данных.

// Порядок совпадает с PlanId в @replyra/shared. Держим плоским списком, чтобы
// select никогда не предложил значение, которое API отвергнет.
export const PLAN_IDS = ["free", "start", "pro", "business", "enterprise"] as const
export type PlanId = (typeof PLAN_IDS)[number]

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
