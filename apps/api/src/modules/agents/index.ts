import { Elysia, t } from "elysia"
import {
  type AgentInput,
  agentChannelCount,
  createAgentWithinLimit,
  deleteAgent,
  getAgent,
  listAgents,
  updateAgent,
  updateAgentStatus,
} from "../../services/agents"
import { requireUserWorkspace } from "../../services/workspace"
import { authPlugin } from "../auth/plugin"

const agentInputSchema = t.Object({
  name: t.String({ minLength: 1, maxLength: 100 }),
  language: t.Optional(t.String()),
  voice: t.Optional(t.Union([t.String(), t.Null()])),
  tone: t.Optional(t.String()),
  systemPrompt: t.Optional(t.Union([t.String(), t.Null()])),
  temperature: t.Optional(t.Number({ minimum: 0, maximum: 100 })),
  model: t.Optional(t.Union([t.String(), t.Null()])),
})

const statusSchema = t.Union([t.Literal("draft"), t.Literal("active"), t.Literal("paused")])

export const agentsModule = new Elysia({ prefix: "/agents", tags: ["agents"] })
  .use(authPlugin)
  .get(
    "/",
    async ({ user }) => {
      const ws = await requireUserWorkspace(user.id)
      return listAgents(ws.id)
    },
    { auth: true },
  )
  .post(
    "/",
    async ({ user, body, set }) => {
      const ws = await requireUserWorkspace(user.id)
      // Тарифный лимит агентов — «1 агент» на карточке теперь закон, не текст.
      // Проверка и вставка — атомарно (см. createAgentWithinLimit).
      const created = await createAgentWithinLimit(ws.id, body as AgentInput)
      if (!created.ok) {
        set.status = 403
        return { error: "agent_limit_reached", limit: created.limit }
      }
      set.status = 201
      return created.agent
    },
    { auth: true, body: agentInputSchema },
  )
  .get(
    "/:id",
    async ({ user, params, set }) => {
      const ws = await requireUserWorkspace(user.id)
      const agent = await getAgent(ws.id, params.id)
      if (!agent) {
        set.status = 404
        return { error: "agent_not_found" }
      }
      return agent
    },
    {
      auth: true,
      params: t.Object({ id: t.String() }),
      query: t.Object({ force: t.Optional(t.String()) }),
    },
  )
  .put(
    "/:id",
    async ({ user, params, body, set }) => {
      const ws = await requireUserWorkspace(user.id)
      const agent = await updateAgent(ws.id, params.id, body as Partial<AgentInput>)
      if (!agent) {
        set.status = 404
        return { error: "agent_not_found" }
      }
      return agent
    },
    { auth: true, params: t.Object({ id: t.String() }), body: agentInputSchema },
  )
  .patch(
    "/:id/status",
    async ({ user, params, body, set }) => {
      const ws = await requireUserWorkspace(user.id)
      const agent = await updateAgentStatus(ws.id, params.id, body.status)
      if (!agent) {
        set.status = 404
        return { error: "agent_not_found" }
      }
      return agent
    },
    {
      auth: true,
      params: t.Object({ id: t.String() }),
      body: t.Object({ status: statusSchema }),
    },
  )
  .delete(
    "/:id",
    async ({ user, params, query, set }) => {
      const ws = await requireUserWorkspace(user.id)
      // Verify the agent exists in this workspace before deleting (404 if not).
      const existing = await getAgent(ws.id, params.id)
      if (!existing) {
        set.status = 404
        return { error: "agent_not_found" }
      }
      // Удаление агента ломает его каналы: внешние ключи объявлены
      // ON DELETE SET NULL, поэтому бот/номер/виджет переживают агента, но
      // перестают отвечать — раньше это происходило молча, а в кабинете канал
      // всё ещё светился зелёным. Требуем осознанного подтверждения.
      const channels = await agentChannelCount(ws.id, params.id)
      if (channels > 0 && query.force !== "true") {
        set.status = 409
        return { error: "agent_has_channels", channels }
      }
      await deleteAgent(ws.id, params.id)
      set.status = 204
    },
    { auth: true, params: t.Object({ id: t.String() }) },
  )
