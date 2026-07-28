import { db, schema } from "@replyra/db"
import { PLANS, type PlanId } from "@replyra/shared"
import { count, eq } from "drizzle-orm"
import { getWorkspaceSubscription } from "./billing"

/**
 * Тарифные лимиты агентов и каналов. До этого числа «1 агент» / «3 канала»
 * на карточках тарифов были только текстом: Free-клиент мог создать сколько
 * угодно агентов и подключить все каналы — платить за апгрейд было не за что,
 * кроме квоты сообщений. Лимиты читаются из plans.ts (0 = безлимит) и
 * проверяются в точке создания/подключения, а не постфактум.
 */
export type LimitCheck = { allowed: boolean; used: number; limit: number }

function planLimits(plan: string): { agents: number; channels: number } {
  const p = PLANS[plan as PlanId] ?? PLANS.free
  return { agents: p.agentLimit, channels: p.channelLimit }
}

export async function checkAgentLimit(workspaceId: string): Promise<LimitCheck> {
  const sub = await getWorkspaceSubscription(workspaceId)
  const limit = planLimits(sub.plan).agents
  if (limit === 0) return { allowed: true, used: 0, limit: 0 }
  const [row] = await db
    .select({ n: count() })
    .from(schema.agents)
    .where(eq(schema.agents.workspaceId, workspaceId))
  const used = row?.n ?? 0
  return { allowed: used < limit, used, limit }
}

export type ChannelKind = "telegram" | "instagram" | "whatsapp" | "widget"

/**
 * Канал = одно подключение, через которое пишут клиенты: Telegram-бот,
 * личный Telegram-аккаунт, Instagram- или WhatsApp-аккаунт. CRM каналом
 * не считается — это выгрузка лидов, а не входящий трафик.
 *
 * Кроме числа каналов проверяется и СЕМЕЙСТВО: на Start разрешён только
 * Telegram (allowedChannels: "telegram" в plans.ts) — Instagram/WhatsApp
 * отвечают reason: "channel_not_in_plan", даже когда счётчик позволяет.
 *
 * Виджет сайта в лимит НЕ входит: лендинг и онбординг продают «Telegram и
 * чат на сайте» вместе, а прежний подсчёт съедал виджетом единственный слот
 * Start — пользователь, прошедший онбординг через виджет, не мог подключить
 * бота. Обход «сколько угодно виджетов» закрыт иначе: один виджет на агента
 * (см. POST /widgets), а число агентов ограничено тарифом.
 */
export async function checkChannelLimit(
  workspaceId: string,
  kind: ChannelKind,
): Promise<LimitCheck & { reason?: "channel_not_in_plan" }> {
  const sub = await getWorkspaceSubscription(workspaceId)
  const plan = PLANS[sub.plan as PlanId] ?? PLANS.free
  // Виджет исключён из ограничения «только Telegram» сознательно: чат на
  // сайте мы продаём на лендинге как доступный сегодня, в том числе на
  // бесплатном тарифе. Ограничение касается Instagram и WhatsApp.
  if (plan.allowedChannels === "telegram" && kind !== "telegram" && kind !== "widget") {
    return { allowed: false, used: 0, limit: plan.channelLimit, reason: "channel_not_in_plan" }
  }
  const limit = planLimits(sub.plan).channels
  if (limit === 0 || kind === "widget") return { allowed: true, used: 0, limit }
  const tables = [
    schema.telegramBots,
    schema.telegramAccounts,
    schema.instagramAccounts,
    schema.whatsappAccounts,
  ] as const
  const counts = await Promise.all(
    tables.map((t) =>
      db
        .select({ n: count() })
        .from(t)
        .where(eq(t.workspaceId, workspaceId))
        .then((r) => r[0]?.n ?? 0),
    ),
  )
  const used = counts.reduce((a, b) => a + b, 0)
  return { allowed: used < limit, used, limit }
}
