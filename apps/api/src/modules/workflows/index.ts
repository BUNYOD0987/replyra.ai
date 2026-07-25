import { db, schema } from "@replyra/db"
import { graphCanReply, graphHasCycle, parseWorkflowGraph } from "@replyra/shared"
import { Elysia, t } from "elysia"
import { clampLimit } from "../../lib/query"
import { getAgent } from "../../services/agents"
import { getRunWithSteps, getWorkflow, listRuns, saveWorkflow } from "../../services/workflows"
import { requireUserWorkspace } from "../../services/workspace"
import { authPlugin } from "../auth/plugin"

const workflowBodySchema = t.Object({
  agentId: t.String(),
  nodesJson: t.String({ maxLength: 500_000 }),
  edgesJson: t.String({ maxLength: 500_000 }),
  name: t.Optional(t.String()),
  // Runtime switch: only an enabled workflow intercepts inbound messages.
  enabled: t.Optional(t.Boolean()),
})

export const workflowsModule = new Elysia({ prefix: "/workflows", tags: ["workflows"] })
  .use(authPlugin)
  .get(
    "/",
    async ({ user, query, set }) => {
      const ws = await requireUserWorkspace(user.id)
      const agent = await getAgent(ws.id, query.agentId)
      if (!agent) {
        set.status = 404
        return { error: "agent_not_found" }
      }
      const workflow = await getWorkflow(ws.id, query.agentId)
      return workflow ?? { nodesJson: "[]", edgesJson: "[]", enabled: false }
    },
    {
      auth: true,
      query: t.Object({ agentId: t.String() }),
    },
  )
  .post(
    "/",
    async ({ user, body, set }) => {
      const ws = await requireUserWorkspace(user.id)
      const agent = await getAgent(ws.id, body.agentId)
      if (!agent) {
        set.status = 404
        return { error: "agent_not_found" }
      }
      // Проверяем граф всегда, когда сохранённый сценарий ОКАЖЕТСЯ включённым,
      // а не только когда тумблер щёлкают прямо сейчас.
      //
      // Автосохранение редактора шлёт nodes/edges без поля enabled, и проверка
      // не срабатывала: включённый сценарий можно было довести до состояния
      // «ни одной отвечающей ноды» простым редактированием. Тумблер при этом
      // остаётся «Активен» — и бот молча перестаёт отвечать клиентам.
      const current = await getWorkflow(ws.id, body.agentId)
      const willBeEnabled = body.enabled ?? current?.enabled ?? false
      if (willBeEnabled) {
        const parsed = parseWorkflowGraph(body.nodesJson, body.edgesJson)
        if (!parsed.ok) {
          set.status = 422
          return { error: "invalid_graph", detail: parsed.error }
        }
        // Наличия «Старта» мало. Включённый сценарий перехватывает обычный
        // автоответ целиком, поэтому граф, из которого не дотянуться ни до
        // одной отвечающей ноды, — это выключенный бот, а не сценарий.
        if (!graphCanReply(parsed.graph)) {
          set.status = 422
          return { error: "graph_cannot_reply" }
        }
        // Петля в графе движку не по зубам: он крутит её до бюджета в 50 шагов
        // и валит прогон. Клиент при этом не получает ответа вовсе, а владелец
        // узнаёт об этом из красной строки в истории — когда уже поздно.
        if (graphHasCycle(parsed.graph)) {
          set.status = 422
          return { error: "graph_has_cycle" }
        }
      }
      // Флип тумблера — событие для журнала действий: именно оно меняет,
      // как агент отвечает живым клиентам.
      const prev = current
      const saved = await saveWorkflow(ws.id, body.agentId, {
        nodesJson: body.nodesJson,
        edgesJson: body.edgesJson,
        name: body.name,
        enabled: body.enabled,
      })
      if (body.enabled !== undefined && (prev?.enabled ?? false) !== saved.enabled) {
        await db.insert(schema.auditLogs).values({
          workspaceId: ws.id,
          actorId: user.id,
          action: saved.enabled ? "workflow.enabled" : "workflow.disabled",
          payloadJson: JSON.stringify({ agentId: body.agentId }),
        })
      }
      return saved
    },
    { auth: true, body: workflowBodySchema },
  )
  // Execution log for the agent's workflow, newest first. The runtime writes
  // these rows on every triggered inbound message; this is the read side.
  .get(
    "/runs",
    async ({ user, query }) => {
      const ws = await requireUserWorkspace(user.id)
      const runs = await listRuns(ws.id, query.agentId, clampLimit(query.limit, 20, 100))
      return { runs }
    },
    {
      auth: true,
      query: t.Object({ agentId: t.String(), limit: t.Optional(t.String()) }),
    },
  )
  .get(
    "/runs/:id",
    async ({ user, params, set }) => {
      const ws = await requireUserWorkspace(user.id)
      const detail = await getRunWithSteps(ws.id, params.id)
      if (!detail) {
        set.status = 404
        return { error: "run_not_found" }
      }
      return detail
    },
    { auth: true, params: t.Object({ id: t.String() }) },
  )
