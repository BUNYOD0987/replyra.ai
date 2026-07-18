import { db, schema } from "@replyra/db"
import { PLANS, type PlanId, getPlan } from "@replyra/shared"
import { count, desc, eq } from "drizzle-orm"
import { Elysia, t } from "elysia"
import { isAdminEmail } from "../../lib/admin"
import { authPlugin } from "../auth/plugin"

/**
 * Platform-admin data API (read + plan management).
 *
 * Access is gated on the SERVER: `/me` answers for any signed-in user so the
 * web can decide whether to show the panel, but every data route re-checks
 * `isAdminEmail` and 403s a non-admin. The client is never trusted — hiding the
 * link in the UI is convenience, not security.
 */
const PLAN_IDS = Object.keys(PLANS) as PlanId[]

export const adminDataModule = new Elysia({ prefix: "/admin", tags: ["admin"] })
  .use(authPlugin)

  /** Any signed-in user: is this account a platform admin? Drives the UI gate. */
  .get("/me", ({ user }) => ({ isAdmin: isAdminEmail(user.email) }), { auth: true })

  /** Global rollup across every workspace. Admin only. */
  .get(
    "/overview",
    async ({ user, set }) => {
      if (!isAdminEmail(user.email)) {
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
      if (!isAdminEmail(user.email)) {
        set.status = 403
        return { error: "forbidden" }
      }

      // Per-workspace agent + conversation counts, folded in by id.
      const [rows, agentCounts, convCounts] = await Promise.all([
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
      ])

      const agentBy = new Map(agentCounts.map((r) => [r.workspaceId, r.n]))
      const convBy = new Map(convCounts.map((r) => [r.workspaceId, r.n]))

      return rows.map((w) => ({
        ...w,
        agents: agentBy.get(w.id) ?? 0,
        conversations: convBy.get(w.id) ?? 0,
      }))
    },
    { auth: true },
  )

  /** Change a workspace's plan by hand (comp, ban-to-free, manual upgrade). */
  .patch(
    "/workspaces/:id/plan",
    async ({ user, params, body, set }) => {
      if (!isAdminEmail(user.email)) {
        set.status = 403
        return { error: "forbidden" }
      }
      if (!PLAN_IDS.includes(body.plan as PlanId)) {
        set.status = 400
        return { error: "invalid_plan" }
      }

      const [updated] = await db
        .update(schema.workspaces)
        .set({ plan: body.plan })
        .where(eq(schema.workspaces.id, params.id))
        .returning({ id: schema.workspaces.id, plan: schema.workspaces.plan })

      if (!updated) {
        set.status = 404
        return { error: "not_found" }
      }
      // Audit the manual change so plan edits aren't invisible.
      await db.insert(schema.auditLogs).values({
        workspaceId: params.id,
        actorId: user.id,
        action: "admin.plan.change",
        payloadJson: JSON.stringify({ plan: body.plan, by: user.email }),
      })
      return updated
    },
    {
      auth: true,
      params: t.Object({ id: t.String() }),
      body: t.Object({ plan: t.String() }),
    },
  )
