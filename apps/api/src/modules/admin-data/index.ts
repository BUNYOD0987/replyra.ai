import { db, schema } from "@replyra/db"
import { QUEUE, getQueue } from "@replyra/queues"
import { ASSIGNABLE_PLANS, type PlanId, getPlan } from "@replyra/shared"
import { and, count, desc, eq, gte, sql } from "drizzle-orm"
import { Elysia, t } from "elysia"
import { canHelpUsers, isDeveloperEmail, platformRole } from "../../lib/admin"
import { workspaceBotStatus } from "../../lib/bot-status"
import { deleteUserAccount } from "../../services/account"
import { banUser, checkBanAction, recordPlatformAction, unbanUser } from "../../services/ban"
import { activateSubscription } from "../../services/billing"
import {
  activatePlanRequest,
  cancelPlanRequest,
  createStaffLink,
  listPlanRequests,
  staffLinkedChats,
  unlinkStaff,
} from "../../services/sales"
import { authPlugin } from "../auth/plugin"

/**
 * Platform-admin data API (read + plan management).
 *
 * Access is gated on the SERVER: `/me` answers for any signed-in user so the
 * web can decide whether to show the panel, but every data route re-checks
 * the appropriate gate and 403s the unauthorized. The client is never trusted — hiding the
 * link in the UI is convenience, not security.
 */

/** Цель платформенного действия: ровно те поля, по которым решает checkBanAction. */
async function findTarget(id: string) {
  const [row] = await db
    .select({ id: schema.user.id, email: schema.user.email, bannedAt: schema.user.bannedAt })
    .from(schema.user)
    .where(eq(schema.user.id, id))
    .limit(1)
  return row ?? null
}

export const adminDataModule = new Elysia({ prefix: "/admin", tags: ["admin"] })
  .use(authPlugin)

  /** Any signed-in user: their platform role. Drives the UI gate. */
  .get("/me", async ({ user }) => ({ role: await platformRole(user.email) }), { auth: true })

  /** Global rollup across every workspace. Admin only. */
  .get(
    "/overview",
    async ({ user, set }) => {
      if (!isDeveloperEmail(user.email)) {
        set.status = 403
        return { error: "forbidden" }
      }

      const [[users], [workspaces], [conversations], [messages], byPlan] = await Promise.all([
        db.select({ n: count() }).from(schema.user),
        db.select({ n: count() }).from(schema.workspaces),
        db.select({ n: count() }).from(schema.conversations),
        db.select({ n: count() }).from(schema.messages),
        db
          .select({ plan: schema.workspaces.plan, n: count() })
          .from(schema.workspaces)
          .groupBy(schema.workspaces.plan),
      ])

      // MRR estimate: sum each workspace's plan price (UZS/month).
      const mrrUZS = byPlan.reduce((sum, r) => sum + (getPlan(r.plan)?.priceUZS ?? 0) * r.n, 0)

      return {
        totals: {
          users: users?.n ?? 0,
          workspaces: workspaces?.n ?? 0,
          conversations: conversations?.n ?? 0,
          messages: messages?.n ?? 0,
        },
        byPlan: byPlan.map((r) => ({ plan: r.plan, count: r.n })),
        mrrUZS,
      }
    },
    { auth: true },
  )

  /** Every workspace with its owner, plan, and activity. Admin only. */
  .get(
    "/workspaces",
    async ({ user, set }) => {
      if (!(await canHelpUsers(user.email))) {
        set.status = 403
        return { error: "forbidden" }
      }

      // Everything per workspace, batched as groupBy queries (no N+1):
      // counts, connected channels, knowledge size, and message usage for the
      // current calendar month (same period getMonthUsage meters quota by).
      const monthStart = new Date()
      monthStart.setDate(1)
      monthStart.setHours(0, 0, 0, 0)

      const [
        rows,
        agentCounts,
        convCounts,
        kbCounts,
        tgCounts,
        igCounts,
        waCounts,
        b24,
        amo,
        usage,
      ] = await Promise.all([
        db
          .select({
            id: schema.workspaces.id,
            name: schema.workspaces.name,
            plan: schema.workspaces.plan,
            createdAt: schema.workspaces.createdAt,
            ownerEmail: schema.user.email,
            ownerName: schema.user.name,
          })
          .from(schema.workspaces)
          .leftJoin(schema.user, eq(schema.workspaces.ownerId, schema.user.id))
          .orderBy(desc(schema.workspaces.createdAt)),
        db
          .select({ workspaceId: schema.agents.workspaceId, n: count() })
          .from(schema.agents)
          .groupBy(schema.agents.workspaceId),
        db
          .select({ workspaceId: schema.conversations.workspaceId, n: count() })
          .from(schema.conversations)
          .groupBy(schema.conversations.workspaceId),
        db
          .select({ workspaceId: schema.knowledgeSources.workspaceId, n: count() })
          .from(schema.knowledgeSources)
          .groupBy(schema.knowledgeSources.workspaceId),
        db
          .select({ workspaceId: schema.telegramBots.workspaceId, n: count() })
          .from(schema.telegramBots)
          .groupBy(schema.telegramBots.workspaceId),
        db
          .select({ workspaceId: schema.instagramAccounts.workspaceId, n: count() })
          .from(schema.instagramAccounts)
          .groupBy(schema.instagramAccounts.workspaceId),
        db
          .select({ workspaceId: schema.whatsappAccounts.workspaceId, n: count() })
          .from(schema.whatsappAccounts)
          .groupBy(schema.whatsappAccounts.workspaceId),
        db
          .select({ workspaceId: schema.bitrix24Connections.workspaceId })
          .from(schema.bitrix24Connections),
        db
          .select({ workspaceId: schema.amocrmConnections.workspaceId })
          .from(schema.amocrmConnections),
        db
          .select({
            workspaceId: schema.usageEvents.workspaceId,
            n: sql<number>`coalesce(sum(${schema.usageEvents.qty}), 0)::int`,
          })
          .from(schema.usageEvents)
          .where(gte(schema.usageEvents.createdAt, monthStart))
          .groupBy(schema.usageEvents.workspaceId),
      ])

      const by = <T extends { workspaceId: string }>(list: T[], pick: (r: T) => number) =>
        new Map(list.map((r) => [r.workspaceId, pick(r)]))
      const agentBy = by(agentCounts, (r) => r.n)
      const convBy = by(convCounts, (r) => r.n)
      const kbBy = by(kbCounts, (r) => r.n)
      const tgBy = by(tgCounts, (r) => r.n)
      const igBy = by(igCounts, (r) => r.n)
      const waBy = by(waCounts, (r) => r.n)
      const usageBy = by(usage, (r) => r.n)
      const b24Set = new Set(b24.map((r) => r.workspaceId))
      const amoSet = new Set(amo.map((r) => r.workspaceId))

      return rows.map((w) => ({
        ...w,
        agents: agentBy.get(w.id) ?? 0,
        conversations: convBy.get(w.id) ?? 0,
        knowledgeSources: kbBy.get(w.id) ?? 0,
        usedMessages: usageBy.get(w.id) ?? 0,
        // 0 = безлимит (enterprise) — как в quota-сервисе.
        messageQuota: getPlan(w.plan)?.messageQuota ?? 0,
        channels: {
          telegram: (tgBy.get(w.id) ?? 0) > 0,
          instagram: (igBy.get(w.id) ?? 0) > 0,
          whatsapp: (waBy.get(w.id) ?? 0) > 0,
          bitrix24: b24Set.has(w.id),
          amocrm: amoSet.has(w.id),
        },
      }))
    },
    { auth: true },
  )

  /** Диагностика одного воркспейса для поддержки: каналы, агенты, диалоги,
   * usage и вердикт «почему бот молчит». Read-only. Гейт canHelpUsers. */
  .get(
    "/workspaces/:id/detail",
    async ({ user, params, set }) => {
      if (!(await canHelpUsers(user.email))) {
        set.status = 403
        return { error: "forbidden" }
      }
      const [ws] = await db
        .select({
          id: schema.workspaces.id,
          name: schema.workspaces.name,
          plan: schema.workspaces.plan,
          createdAt: schema.workspaces.createdAt,
          ownerEmail: schema.user.email,
          ownerName: schema.user.name,
          // ownerId нужен кабинету, чтобы дёрнуть /admin/users/:id/*.
          ownerId: schema.workspaces.ownerId,
          ownerBannedAt: schema.user.bannedAt,
          ownerBanReason: schema.user.banReason,
        })
        .from(schema.workspaces)
        .leftJoin(schema.user, eq(schema.workspaces.ownerId, schema.user.id))
        .where(eq(schema.workspaces.id, params.id))
        .limit(1)
      if (!ws) {
        set.status = 404
        return { error: "not_found" }
      }
      const wsId = params.id

      const monthStart = new Date()
      monthStart.setDate(1)
      monthStart.setHours(0, 0, 0, 0)
      const recentSince = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000)

      const [agentsRows, tg, ig, wa, wid, b24, amo, usageRow, recentConvs, recentCnt] =
        await Promise.all([
          db
            .select({
              id: schema.agents.id,
              name: schema.agents.name,
              status: schema.agents.status,
            })
            .from(schema.agents)
            .where(eq(schema.agents.workspaceId, wsId))
            .orderBy(desc(schema.agents.createdAt)),
          db
            .select({ n: count() })
            .from(schema.telegramBots)
            .where(eq(schema.telegramBots.workspaceId, wsId)),
          db
            .select({ n: count() })
            .from(schema.instagramAccounts)
            .where(eq(schema.instagramAccounts.workspaceId, wsId)),
          db
            .select({ n: count() })
            .from(schema.whatsappAccounts)
            .where(eq(schema.whatsappAccounts.workspaceId, wsId)),
          db
            .select({ n: count() })
            .from(schema.widgets)
            .where(eq(schema.widgets.workspaceId, wsId)),
          db
            .select({ n: count() })
            .from(schema.bitrix24Connections)
            .where(eq(schema.bitrix24Connections.workspaceId, wsId)),
          db
            .select({ n: count() })
            .from(schema.amocrmConnections)
            .where(eq(schema.amocrmConnections.workspaceId, wsId)),
          db
            .select({ n: sql<number>`coalesce(sum(${schema.usageEvents.qty}), 0)::int` })
            .from(schema.usageEvents)
            .where(
              and(
                eq(schema.usageEvents.workspaceId, wsId),
                gte(schema.usageEvents.createdAt, monthStart),
              ),
            ),
          db
            .select({
              id: schema.conversations.id,
              channel: schema.conversations.channel,
              contactName: schema.conversations.contactName,
              status: schema.conversations.status,
              lastMessageAt: schema.conversations.lastMessageAt,
            })
            .from(schema.conversations)
            .where(eq(schema.conversations.workspaceId, wsId))
            .orderBy(desc(schema.conversations.lastMessageAt))
            .limit(15),
          db
            .select({ n: count() })
            .from(schema.conversations)
            .where(
              and(
                eq(schema.conversations.workspaceId, wsId),
                gte(schema.conversations.lastMessageAt, recentSince),
              ),
            ),
        ])

      const channels = {
        telegram: (tg[0]?.n ?? 0) > 0,
        instagram: (ig[0]?.n ?? 0) > 0,
        whatsapp: (wa[0]?.n ?? 0) > 0,
        widget: (wid[0]?.n ?? 0) > 0,
        bitrix24: (b24[0]?.n ?? 0) > 0,
        amocrm: (amo[0]?.n ?? 0) > 0,
      }
      const activeAgents = agentsRows.filter((a) => a.status === "active").length
      const hasMessagingChannel =
        channels.telegram || channels.instagram || channels.whatsapp || channels.widget
      const botStatus = workspaceBotStatus({
        activeAgents,
        hasMessagingChannel,
        recentConversations: recentCnt[0]?.n ?? 0,
      })

      return {
        workspace: ws,
        channels,
        agents: agentsRows,
        usage: {
          usedMessages: usageRow[0]?.n ?? 0,
          messageQuota: getPlan(ws.plan)?.messageQuota ?? 0,
        },
        recentConversations: recentConvs,
        botStatus,
      }
    },
    { auth: true, params: t.Object({ id: t.String() }) },
  )

  /** Recent payments across every workspace. Admin only. */
  .get(
    "/payments",
    async ({ user, set }) => {
      if (!isDeveloperEmail(user.email)) {
        set.status = 403
        return { error: "forbidden" }
      }
      const rows = await db
        .select({
          id: schema.payments.id,
          provider: schema.payments.provider,
          amount: schema.payments.amount,
          status: schema.payments.status,
          createdAt: schema.payments.createdAt,
          workspaceName: schema.workspaces.name,
          ownerEmail: schema.user.email,
        })
        .from(schema.payments)
        .leftJoin(schema.workspaces, eq(schema.payments.workspaceId, schema.workspaces.id))
        .leftJoin(schema.user, eq(schema.workspaces.ownerId, schema.user.id))
        .orderBy(desc(schema.payments.createdAt))
        .limit(20)
      return rows
    },
    { auth: true },
  )

  /** Action journal: who did what, platform-wide. Admin only. */
  .get(
    "/audit",
    async ({ user, set }) => {
      if (!isDeveloperEmail(user.email)) {
        set.status = 403
        return { error: "forbidden" }
      }
      return db
        .select({
          id: schema.auditLogs.id,
          action: schema.auditLogs.action,
          payloadJson: schema.auditLogs.payloadJson,
          createdAt: schema.auditLogs.createdAt,
          actorEmail: schema.user.email,
          workspaceName: schema.workspaces.name,
        })
        .from(schema.auditLogs)
        .leftJoin(schema.user, eq(schema.auditLogs.actorId, schema.user.id))
        .leftJoin(schema.workspaces, eq(schema.auditLogs.workspaceId, schema.workspaces.id))
        .orderBy(desc(schema.auditLogs.createdAt))
        .limit(30)
    },
    { auth: true },
  )

  /** Every CRM connection on the platform (Bitrix24 + amoCRM). Admin only. */
  .get(
    "/crm",
    async ({ user, set }) => {
      if (!isDeveloperEmail(user.email)) {
        set.status = 403
        return { error: "forbidden" }
      }
      const [b24, amo] = await Promise.all([
        db
          .select({
            portal: schema.bitrix24Connections.portalUrl,
            status: schema.bitrix24Connections.status,
            createdAt: schema.bitrix24Connections.createdAt,
            workspaceName: schema.workspaces.name,
            ownerEmail: schema.user.email,
          })
          .from(schema.bitrix24Connections)
          .leftJoin(
            schema.workspaces,
            eq(schema.bitrix24Connections.workspaceId, schema.workspaces.id),
          )
          .leftJoin(schema.user, eq(schema.workspaces.ownerId, schema.user.id))
          .orderBy(desc(schema.bitrix24Connections.createdAt)),
        db
          .select({
            subdomain: schema.amocrmConnections.subdomain,
            domain: schema.amocrmConnections.domain,
            status: schema.amocrmConnections.status,
            createdAt: schema.amocrmConnections.createdAt,
            workspaceName: schema.workspaces.name,
            ownerEmail: schema.user.email,
          })
          .from(schema.amocrmConnections)
          .leftJoin(
            schema.workspaces,
            eq(schema.amocrmConnections.workspaceId, schema.workspaces.id),
          )
          .leftJoin(schema.user, eq(schema.workspaces.ownerId, schema.user.id))
          .orderBy(desc(schema.amocrmConnections.createdAt)),
      ])
      return {
        connections: [
          ...b24.map((r) => ({
            system: "bitrix24" as const,
            address: r.portal,
            status: r.status,
            createdAt: r.createdAt,
            workspaceName: r.workspaceName,
            ownerEmail: r.ownerEmail,
          })),
          ...amo.map((r) => ({
            system: "amocrm" as const,
            address: `${r.subdomain}.${r.domain}`,
            status: r.status,
            createdAt: r.createdAt,
            workspaceName: r.workspaceName,
            ownerEmail: r.ownerEmail,
          })),
        ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
      }
    },
    { auth: true },
  )

  /** Change a workspace's plan by hand (comp, ban-to-free, manual upgrade). */
  .patch(
    "/workspaces/:id/plan",
    async ({ user, params, body, set }) => {
      if (!isDeveloperEmail(user.email)) {
        set.status = 403
        return { error: "forbidden" }
      }
      const plan = body.plan as PlanId
      // ASSIGNABLE_PLANS, а не все ключи PLANS: легаси-алиас "start" скрыт со
      // страницы «Оплата», и назначать его клиенту — сажать его на тариф,
      // которого он у себя не увидит.
      if (!ASSIGNABLE_PLANS.includes(plan)) {
        set.status = 400
        return { error: "invalid_plan" }
      }

      // The workspace must exist — activateSubscription writes a subscription
      // row FK'd to it and would fail loudly otherwise.
      const [ws] = await db
        .select({ id: schema.workspaces.id })
        .from(schema.workspaces)
        .where(eq(schema.workspaces.id, params.id))
        .limit(1)
      if (!ws) {
        set.status = 404
        return { error: "not_found" }
      }

      // Go through the billing service, NOT a direct workspaces.plan write:
      // subscriptions is the source of truth the client's quota and billing
      // page read, and workspaces.plan is only its cache. Writing the cache
      // alone changed what the admin sees but nothing the customer feels.
      // This updates the subscription (plan + quota + period) and the cache
      // in one transaction, so the new plan takes effect immediately.
      const sub = await activateSubscription(params.id, plan)

      await db.insert(schema.auditLogs).values({
        workspaceId: params.id,
        actorId: user.id,
        action: "admin.plan.change",
        payloadJson: JSON.stringify({ plan, by: user.email }),
      })
      return { id: params.id, plan: sub.plan }
    },
    {
      auth: true,
      params: t.Object({ id: t.String() }),
      body: t.Object({ plan: t.String() }),
    },
  )

  /** Обращения владельцев («написать разработчику»). Admin only. */
  .get(
    "/support",
    async ({ user, set }) => {
      if (!(await canHelpUsers(user.email))) {
        set.status = 403
        return { error: "forbidden" }
      }
      return db
        .select({
          id: schema.supportMessages.id,
          email: schema.supportMessages.email,
          text: schema.supportMessages.text,
          status: schema.supportMessages.status,
          reply: schema.supportMessages.reply,
          createdAt: schema.supportMessages.createdAt,
          workspaceName: schema.workspaces.name,
        })
        .from(schema.supportMessages)
        .leftJoin(schema.workspaces, eq(schema.supportMessages.workspaceId, schema.workspaces.id))
        .orderBy(desc(schema.supportMessages.createdAt))
        .limit(100)
    },
    { auth: true },
  )

  /** Отметить обращение прочитанным. Admin only. */
  .post(
    "/support/:id/read",
    async ({ user, params, set }) => {
      if (!(await canHelpUsers(user.email))) {
        set.status = 403
        return { error: "forbidden" }
      }
      await db
        .update(schema.supportMessages)
        .set({ status: "read" })
        .where(eq(schema.supportMessages.id, params.id))
      return { ok: true }
    },
    { auth: true, params: t.Object({ id: t.String() }) },
  )

  /** Ответ разработчика на обращение — автор увидит его в настройках. Admin only. */
  .post(
    "/support/:id/reply",
    async ({ user, params, body, set }) => {
      if (!(await canHelpUsers(user.email))) {
        set.status = 403
        return { error: "forbidden" }
      }
      await db
        .update(schema.supportMessages)
        .set({ reply: body.text.trim(), repliedAt: new Date(), status: "replied" })
        .where(eq(schema.supportMessages.id, params.id))
      return { ok: true }
    },
    {
      auth: true,
      params: t.Object({ id: t.String() }),
      body: t.Object({ text: t.String({ minLength: 1, maxLength: 2000 }) }),
    },
  )

  /** Последние ошибки платформы (API + воркеры). Admin only. */
  .get(
    "/errors",
    async ({ user, set }) => {
      if (!isDeveloperEmail(user.email)) {
        set.status = 403
        return { error: "forbidden" }
      }
      return db
        .select()
        .from(schema.platformErrors)
        .orderBy(desc(schema.platformErrors.createdAt))
        .limit(100)
    },
    { auth: true },
  )

  /**
   * Состояние очередей — то же, что Bull Board, но своими данными и в своём
   * интерфейсе. Bull Board остаётся для глубокой отладки (повторить задачу,
   * посмотреть payload), а на этот вопрос — «жива ли доставка сообщений
   * прямо сейчас» — должен отвечать сам кабинет, без ухода на чужую панель.
   *
   * failed>0 в telegram-inbound значит, что сообщения клиентов не дошли до
   * агента; waiting, который не убывает, значит, что воркер лежит.
   */
  .get(
    "/queues-health",
    async ({ user, set }) => {
      if (!isDeveloperEmail(user.email)) {
        set.status = 403
        return { error: "forbidden" }
      }
      const names = Object.values(QUEUE)
      const queues = await Promise.all(
        names.map(async (name) => {
          try {
            const c = await getQueue(name).getJobCounts()
            return {
              name,
              active: c.active ?? 0,
              waiting: c.waiting ?? 0,
              failed: c.failed ?? 0,
              delayed: c.delayed ?? 0,
              completed: c.completed ?? 0,
              ok: true,
            }
          } catch {
            // Redis недоступен — очередь не «пустая», она НЕИЗВЕСТНА. Ноль
            // здесь выглядел бы как «всё спокойно», что ровно наоборот.
            return { name, active: 0, waiting: 0, failed: 0, delayed: 0, completed: 0, ok: false }
          }
        }),
      )
      return { queues }
    },
    { auth: true },
  )

  /**
   * Задачи одной очереди по состоянию — данные для своей страницы очередей.
   *
   * Bull Board делает то же самое, но это отдельное приложение с чужим
   * оформлением; отладка доставки должна жить внутри продукта.
   *
   * `data` обрезается: в payload лежит текст сообщения клиента, и вываливать
   * его целиком в интерфейс поддержки незачем — для понимания, что за задача,
   * хватает начала.
   */
  .get(
    "/queues/:name/jobs",
    async ({ user, params, query, set }) => {
      if (!isDeveloperEmail(user.email)) {
        set.status = 403
        return { error: "forbidden" }
      }
      const name = params.name as (typeof QUEUE)[keyof typeof QUEUE]
      if (!Object.values(QUEUE).includes(name)) {
        set.status = 404
        return { error: "unknown_queue" }
      }
      const state = (query.state ?? "failed") as
        | "failed"
        | "waiting"
        | "active"
        | "completed"
        | "delayed"
      const limit = Math.min(Number(query.limit ?? 25), 100)

      const jobs = await getQueue(name).getJobs([state], 0, limit - 1, false)
      return {
        jobs: jobs.filter(Boolean).map((j) => ({
          id: String(j.id),
          name: j.name,
          attempts: j.attemptsMade,
          at: j.timestamp ?? null,
          finishedAt: j.finishedOn ?? null,
          failedReason: j.failedReason ? String(j.failedReason).slice(0, 300) : null,
          preview: JSON.stringify(j.data ?? {}).slice(0, 200),
        })),
      }
    },
    {
      auth: true,
      params: t.Object({ name: t.String() }),
      query: t.Object({ state: t.Optional(t.String()), limit: t.Optional(t.String()) }),
    },
  )

  /** Повторить упавшую задачу — то, ради чего раньше уходили в Bull Board. */
  .post(
    "/queues/:name/jobs/:id/retry",
    async ({ user, params, set }) => {
      if (!isDeveloperEmail(user.email)) {
        set.status = 403
        return { error: "forbidden" }
      }
      const name = params.name as (typeof QUEUE)[keyof typeof QUEUE]
      if (!Object.values(QUEUE).includes(name)) {
        set.status = 404
        return { error: "unknown_queue" }
      }
      const job = await getQueue(name).getJob(params.id)
      if (!job) {
        set.status = 404
        return { error: "not_found" }
      }
      await job.retry()
      return { ok: true }
    },
    { auth: true, params: t.Object({ name: t.String(), id: t.String() }) },
  )

  /* ── Платформенные действия над пользователями (только developer) ──
   *
   * Консоль поддержки (роль admin) сюда не допускается: она видит состояние,
   * но ничего не меняет. Гейт стоит ДО обращения к базе — посторонний не
   * должен перебором выяснять, какие пользователи существуют.
   *
   * Правила «кого и когда можно» живут в services/ban (checkBanAction) и
   * покрыты тестами там: роль developer читается из ADMIN_EMAILS в процессе
   * API, и через HTTP эти ветки не достать. */
  .post(
    "/users/:id/ban",
    async ({ user, params, body, set }) => {
      if (!isDeveloperEmail(user.email)) {
        set.status = 403
        return { error: "forbidden" }
      }
      const reason = body.reason.trim()
      if (!reason) {
        // Причину видит забаненный на входе: пустая строка выглядит там как
        // поломка, а не как объяснение.
        set.status = 422
        return { error: "reason_required" }
      }
      const target = await findTarget(params.id)
      if (!target) {
        set.status = 404
        return { error: "not_found" }
      }
      const denied = checkBanAction("ban", target, user.id)
      if (denied) {
        set.status = 409
        return { error: denied }
      }
      await banUser(target.id, user.id, reason)
      await recordPlatformAction(user.id, "user.ban", { email: target.email, reason })
      set.status = 204
    },
    { auth: true, params: t.Object({ id: t.String() }), body: t.Object({ reason: t.String() }) },
  )
  .post(
    "/users/:id/unban",
    async ({ user, params, set }) => {
      if (!isDeveloperEmail(user.email)) {
        set.status = 403
        return { error: "forbidden" }
      }
      const target = await findTarget(params.id)
      if (!target) {
        set.status = 404
        return { error: "not_found" }
      }
      const denied = checkBanAction("unban", target, user.id)
      if (denied) {
        set.status = 409
        return { error: denied }
      }
      await unbanUser(target.id)
      await recordPlatformAction(user.id, "user.unban", { email: target.email })
      set.status = 204
    },
    { auth: true, params: t.Object({ id: t.String() }) },
  )
  .delete(
    "/users/:id",
    async ({ user, params, set }) => {
      if (!isDeveloperEmail(user.email)) {
        set.status = 403
        return { error: "forbidden" }
      }
      const target = await findTarget(params.id)
      if (!target) {
        set.status = 404
        return { error: "not_found" }
      }
      const denied = checkBanAction("delete", target, user.id)
      if (denied) {
        set.status = 409
        return { error: denied }
      }
      // Пишем в аудит ДО удаления: после него email цели взять уже неоткуда,
      // а сама запись обязана остаться в журнале.
      await recordPlatformAction(user.id, "user.delete", { email: target.email })
      await deleteUserAccount(target.id)
      set.status = 204
    },
    { auth: true, params: t.Object({ id: t.String() }) },
  )

  /* ── Продажи: заявки на тариф и уведомления владельцу ───────────────
   * Только developer: заявка — это деньги, а support-admin денег не видит
   * (см. уровни доступа в lib/admin). */

  .get(
    "/plan-requests",
    async ({ user, set }) => {
      if (!isDeveloperEmail(user.email)) {
        set.status = 403
        return { error: "forbidden" }
      }
      return { requests: await listPlanRequests() }
    },
    { auth: true },
  )

  .post(
    "/plan-requests/:id/activate",
    async ({ user, params, set }) => {
      if (!isDeveloperEmail(user.email)) {
        set.status = 403
        return { error: "forbidden" }
      }
      const res = await activatePlanRequest(params.id, user.email)
      if (!res.ok) {
        set.status = res.error === "not_found" ? 404 : 409
        return { error: res.error }
      }
      return res
    },
    { auth: true, params: t.Object({ id: t.String() }) },
  )

  .post(
    "/plan-requests/:id/cancel",
    async ({ user, params, set }) => {
      if (!isDeveloperEmail(user.email)) {
        set.status = 403
        return { error: "forbidden" }
      }
      const res = await cancelPlanRequest(params.id, user.email)
      if (!res.ok) {
        set.status = res.error === "not_found" ? 404 : 409
        return { error: res.error }
      }
      return res
    },
    { auth: true, params: t.Object({ id: t.String() }) },
  )

  /** Статус привязки Telegram для уведомлений. */
  .get(
    "/staff-telegram",
    async ({ user, set }) => {
      if (!isDeveloperEmail(user.email)) {
        set.status = 403
        return { error: "forbidden" }
      }
      return { linked: await staffLinkedChats(user.id) }
    },
    { auth: true },
  )

  /** Одноразовая ссылка: открыть в Telegram — и чат начнёт получать уведомления. */
  .post(
    "/staff-telegram/link",
    async ({ user, set }) => {
      if (!isDeveloperEmail(user.email)) {
        set.status = 403
        return { error: "forbidden" }
      }
      return { url: await createStaffLink(user.id) }
    },
    { auth: true },
  )

  .delete(
    "/staff-telegram",
    async ({ user, set }) => {
      if (!isDeveloperEmail(user.email)) {
        set.status = 403
        return { error: "forbidden" }
      }
      await unlinkStaff(user.id)
      return { ok: true }
    },
    { auth: true },
  )
