import {
  SETUP_MAX_ANSWERS,
  SETUP_MAX_ANSWER_CHARS,
  SETUP_MAX_QUESTION_CHARS,
  countAnswers,
  runSetupInterview,
} from "@replyra/ai"
import { Elysia, t } from "elysia"
import { allowDaily } from "../../lib/redis-limiter"
import {
  type AgentToolInput,
  createAgentTool,
  deleteAgentTool,
  getAgentTool,
  listAgentTools,
  updateAgentTool,
  validateAgentToolInput,
} from "../../services/agent-tools"
import {
  type AgentInput,
  agentChannelCount,
  countAgentConversations,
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
  // Пауза перед ответом, секунды: агент ждёт, не допишет ли клиент ещё. 0 — не
  // ждать. Потолок 15: дольше — это уже не «дождаться вопроса», а «не ответить».
  replyDelaySec: t.Optional(t.Integer({ minimum: 0, maximum: 15 })),
  // График работы: {"open":"09:00","close":"21:00","closedDays":[0]}; null — график не задан.
  hoursJson: t.Optional(t.Union([t.String({ maxLength: 300 }), t.Null()])),
})

const statusSchema = t.Union([t.Literal("draft"), t.Literal("active"), t.Literal("paused")])

/**
 * Сколько шагов интервью «Настроить в чате с ИИ» в сутки на воркспейс.
 *
 * Квоту сообщений интервью не тратит — это настройка, а не разговор с
 * клиентом. Но каждый шаг — платный вызов модели, и без потолка маршрут стал
 * бы бесплатным чат-ботом для любого зарегистрированного. 80 шагов — это
 * больше десяти полных интервью в день: живому владельцу столько не нужно.
 */
const SETUP_CHAT_DAILY_LIMIT = 80

const setupTurnSchema = t.Object({
  role: t.Union([t.Literal("assistant"), t.Literal("user")]),
  text: t.String({ minLength: 1, maxLength: SETUP_MAX_ANSWER_CHARS }),
})

/* ── Пользовательские инструменты агента (HTTP-вебхуки) ─────────── */

const toolInputSchema = t.Object({
  name: t.String(),
  description: t.String(),
  method: t.Optional(t.Union([t.Literal("GET"), t.Literal("POST")])),
  url: t.String(),
  headersJson: t.Optional(t.Union([t.String(), t.Null()])),
  parametersJson: t.Optional(t.Union([t.String(), t.Null()])),
  enabled: t.Optional(t.Boolean()),
})

// t.Partial от t.Object вызывает цикл вывода типов у Elysia (TS7022) —
// пишем схему целиком, все поля необязательны.
const toolPatchSchema = t.Object({
  name: t.Optional(t.String()),
  description: t.Optional(t.String()),
  method: t.Optional(t.Union([t.Literal("GET"), t.Literal("POST")])),
  url: t.Optional(t.String()),
  headersJson: t.Optional(t.Union([t.String(), t.Null()])),
  parametersJson: t.Optional(t.Union([t.String(), t.Null()])),
  enabled: t.Optional(t.Boolean()),
})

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
  /**
   * «Настроить в чате с ИИ»: следующий вопрос интервью или готовый черновик
   * агента. Переписку держит кабинет и присылает целиком — сервер ничего не
   * хранит, брошенное интервью не оставляет следов. Агента этот маршрут не
   * создаёт: владелец сначала видит черновик и правит его, а создание идёт
   * обычным POST /agents со всеми его проверками и лимитом тарифа.
   */
  .post(
    "/setup-chat",
    async ({ user, body, set }) => {
      const ws = await requireUserWorkspace(user.id)
      const turns = body.turns
      // Отвечать можно только на реплику владельца, а вопросы модели не бывают
      // длиннее её собственного потолка: всё остальное — не наш кабинет.
      const last = turns[turns.length - 1]
      const answers = countAnswers(turns)
      if (
        last?.role !== "user" ||
        answers > SETUP_MAX_ANSWERS ||
        turns.some((x) => x.role === "assistant" && x.text.length > SETUP_MAX_QUESTION_CHARS)
      ) {
        set.status = 400
        return { error: "invalid_turns" as const }
      }
      if (!(await allowDaily(`setup-chat:${ws.id}`, SETUP_CHAT_DAILY_LIMIT))) {
        set.status = 429
        return { error: "setup_chat_limit" as const }
      }
      try {
        return await runSetupInterview({ locale: body.locale, turns, finish: body.finish })
      } catch {
        // Обе модели не справились. Это сбой поставщика, а не ошибка в теле:
        // кабинет предложит повторить или настроить вручную.
        set.status = 502
        return { error: "setup_chat_failed" as const }
      }
    },
    {
      auth: true,
      body: t.Object({
        locale: t.Union([t.Literal("ru"), t.Literal("uz"), t.Literal("en")]),
        turns: t.Array(setupTurnSchema, { minItems: 1, maxItems: 2 * SETUP_MAX_ANSWERS }),
        finish: t.Optional(t.Boolean()),
      }),
    },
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
      // То же с историей: conversations.agent_id — ON DELETE CASCADE, и все
      // диалоги агента с сообщениями (а из них — выгрузка лидов) пропадают
      // вместе с ним. Подтверждение говорило только о «настройках», и
      // владелец терял переписку с клиентами, не зная об этом. Отдаём оба
      // числа, чтобы кабинет сказал, что именно исчезнет. Код ошибки прежний,
      // когда есть каналы, — его понимает и кабинет, выкаченный до этой правки.
      const [channels, conversations] = await Promise.all([
        agentChannelCount(ws.id, params.id),
        countAgentConversations(ws.id, params.id),
      ])
      if ((channels > 0 || conversations > 0) && query.force !== "true") {
        set.status = 409
        return {
          error: channels > 0 ? "agent_has_channels" : "agent_has_history",
          channels,
          conversations,
        }
      }
      await deleteAgent(ws.id, params.id)
      set.status = 204
    },
    { auth: true, params: t.Object({ id: t.String() }) },
  )

  /* ── Пользовательские инструменты агента (HTTP-вебхуки) —
   маршруты ниже, схемы — рядом с остальными, до цепочки. ── */

  /**
   * Инструменты агента. Отдельный префикс: /agents/:id/tools — список и создание,
   * /agents/:id/tools/:toolId — правка и удаление. Читаются они не отсюда:
   * во время ответа клиента их берут прямо из базы buildTools/webhook.
   */
  .get(
    "/:id/tools",
    async ({ user, params, set }) => {
      const ws = await requireUserWorkspace(user.id)
      if (!(await getAgent(ws.id, params.id))) {
        set.status = 404
        return { error: "agent_not_found" }
      }
      return { tools: await listAgentTools(ws.id, params.id) }
    },
    { auth: true, params: t.Object({ id: t.String() }) },
  )
  .post(
    "/:id/tools",
    async ({ user, params, body, set }) => {
      const ws = await requireUserWorkspace(user.id)
      if (!(await getAgent(ws.id, params.id))) {
        set.status = 404
        return { error: "agent_not_found" }
      }
      const invalid = validateAgentToolInput(body as Partial<AgentToolInput>, false)
      if (invalid) {
        set.status = 400
        return { error: invalid }
      }
      const created = await createAgentTool(ws.id, params.id, body as AgentToolInput)
      if (!created.ok) {
        set.status = created.error === "tool_limit_reached" ? 403 : 409
        return { error: created.error }
      }
      set.status = 201
      return created.tool
    },
    { auth: true, params: t.Object({ id: t.String() }), body: toolInputSchema },
  )
  .patch(
    "/:id/tools/:toolId",
    async ({ user, params, body, set }) => {
      const ws = await requireUserWorkspace(user.id)
      const existing = await getAgentTool(ws.id, params.id, params.toolId)
      if (!existing) {
        set.status = 404
        return { error: "tool_not_found" }
      }
      const invalid = validateAgentToolInput(body as Partial<AgentToolInput>, true)
      if (invalid) {
        set.status = 400
        return { error: invalid }
      }
      const tool = await updateAgentTool(
        ws.id,
        params.id,
        params.toolId,
        body as Partial<AgentToolInput>,
      )
      return tool
    },
    {
      auth: true,
      params: t.Object({ id: t.String(), toolId: t.String() }),
      body: toolPatchSchema,
    },
  )
  .delete(
    "/:id/tools/:toolId",
    async ({ user, params, set }) => {
      const ws = await requireUserWorkspace(user.id)
      const deleted = await deleteAgentTool(ws.id, params.id, params.toolId)
      if (!deleted) {
        set.status = 404
        return { error: "tool_not_found" }
      }
      set.status = 204
    },
    { auth: true, params: t.Object({ id: t.String(), toolId: t.String() }) },
  )
