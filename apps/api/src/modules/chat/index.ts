import {
  NO_KNOWLEDGE_DIRECTIVE,
  agentWebhookTools,
  buildAgent,
  buildKnowledgeContext,
  composeSystemPrompt,
  getStockLookup,
  outOfHoursRule,
} from "@replyra/ai"
import { getPlanModel } from "@replyra/shared"
import { createAgentUIStreamResponse, validateUIMessages } from "ai"
import { Elysia, t } from "elysia"
import { fitHistory, recentMessages } from "../../lib/chat-history"
import { getAgent } from "../../services/agents"
import {
  loadOrCreateConversation,
  loadSandboxHistory,
  persistMessage,
  recordUsage,
} from "../../services/chat"
import { syncLeadIfNew } from "../../services/crm-sync"
import { hasKnowledge } from "../../services/knowledge"
import { checkQuota } from "../../services/quota"
import { requireUserWorkspace } from "../../services/workspace"
import { isOwnerBanned } from "../../services/workspace-ban"
import { authPlugin } from "../auth/plugin"

// Локальная обёртка defaultPrompt удалена: сборка системного промпта теперь
// одна на все каналы (composeSystemPrompt), и собственный промпт агента больше
// не отменяет языковые правила.

export const chatModule = new Elysia({ prefix: "/chat", tags: ["chat"] })
  .use(authPlugin)
  /* Переписка песочницы после перезагрузки страницы — см. loadSandboxHistory. */
  .get(
    "/history",
    async ({ user, query, set }) => {
      const ws = await requireUserWorkspace(user.id)
      const agent = await getAgent(ws.id, query.agentId)
      if (!agent) {
        set.status = 404
        return { error: "agent_not_found" }
      }
      return { messages: await loadSandboxHistory(ws.id, agent.id) }
    },
    { auth: true, query: t.Object({ agentId: t.String() }) },
  )
  .post(
    "/",
    async ({ user, body, request, set }) => {
      const ws = await requireUserWorkspace(user.id)
      const agent = await getAgent(ws.id, body.agentId)
      if (!agent) {
        set.status = 404
        return { error: "agent_not_found" }
      }

      // Бан раньше квоты — см. комментарий в modules/widget. Сюда забаненный
      // владелец в норме не дойдёт (вход ему закрыт), это защита в глубину:
      // появятся участники воркспейса — путь станет достижимым.
      if (await isOwnerBanned(ws.id)) {
        set.status = 204
        return
      }

      // Quota gate (read-only): block when the workspace exceeded its monthly
      // message allowance. Usage itself is written on the reply path.
      const quota = await checkQuota(ws.id)
      if (!quota.allowed) {
        set.status = 402 // Payment Required
        return {
          error: "quota_exceeded",
          used: quota.used,
          quota: quota.quota,
          planId: quota.planId,
        }
      }

      // Форма сообщений проверяется здесь, а не схемой маршрута: тело описано
      // как t.Array(t.Any()), потому что структуру UIMessage задаёт AI SDK и она
      // меняется вместе с ним. Но без этого перехвата ZodError из
      // validateUIMessages уходил в общий обработчик и превращался в 500
      // "internal": клиент не понимал, что именно не так, а в лог (и в Sentry)
      // летел стектрейс библиотеки на КАЖДЫЙ кривой запрос. Кривое тело — это
      // ошибка клиента, а не сбой сервера.
      //
      // История — в рамках, как у виджета (lib/chat-history.ts): последние
      // сообщения, свежая реплика до 2000 символов, всё вместе — в бюджете.
      // Иначе за одно списанное сообщение квоты в модель уходил контекст любого
      // размера.
      let uiMessages: Awaited<ReturnType<typeof validateUIMessages>>
      try {
        uiMessages = await validateUIMessages({ messages: recentMessages(body.messages) })
      } catch {
        set.status = 400
        return { error: "invalid_messages" }
      }
      const fitted = fitHistory(uiMessages)
      if (!fitted) {
        set.status = 413
        return { error: "message_too_large" }
      }
      uiMessages = fitted

      const conversation = await loadOrCreateConversation(ws.id, agent.id, "web")

      // Persist the newest user message before streaming — durable if the
      // stream is aborted or the model errors.
      // «Ответить заново» (useChat.regenerate) присылает тот же последний
      // вопрос с trigger "regenerate-message": он уже сохранён, когда его задали
      // впервые. Раньше каждое нажатие дописывало в «Диалоги» его копию.
      const lastUser = [...uiMessages].reverse().find((m) => m.role === "user")
      if (lastUser && body.trigger !== "regenerate-message") {
        await persistMessage(conversation.id, "user", lastUser.parts)
      }

      // Best-effort CRM sync: create a Bitrix24 lead on the first message of
      // this conversation (idempotent — guarded by crmLeadId). Fire-and-forget
      // so the chat stream isn't delayed by the external REST call.
      const firstText =
        lastUser?.parts
          ?.filter((p) => p.type === "text")
          .map((p) => ("text" in p ? p.text : ""))
          .join(" ") ?? ""
      // .catch обязателен: без него любой отказ CRM становится необработанным
      // промисом, а это в Bun завершает процесс.
      void syncLeadIfNew(conversation, firstText).catch(() => {})

      // AI SDK v7 `onFinish` carries no usage; accumulate it from step results.
      let tokensIn = 0
      let tokensOut = 0

      const ragOn = await hasKnowledge(ws.id)
      // См. widget/index.ts: контекст добавляем до модели, а не после её
      // решения вызвать инструмент.
      // Сбой поиска по базе знаний не должен стоить клиенту ответа. Внутри —
      // обращение к эмбеддинг-модели через шлюз: любой 429, 5xx или таймаут
      // валил задачу целиком, и сообщение оставалось без ответа вообще.
      // Правильная деградация — ответить без базы знаний, а не промолчать.
      const knowledgeContext = ragOn
        ? await buildKnowledgeContext({ workspaceId: ws.id, query: firstText }).catch(
            () => NO_KNOWLEDGE_DIRECTIVE,
          )
        : NO_KNOWLEDGE_DIRECTIVE
      // Нашлись ли под вопрос фрагменты базы знаний. Песочница по этому флагу
      // решает, можно ли сказать «это ответ по вашему прайсу»: с пустой ещё
      // базой агент отвечает «уточню у коллеги», и такая подпись врала.
      const grounded = knowledgeContext !== NO_KNOWLEDGE_DIRECTIVE

      // Сбой чтения подключения склада не должен стоить ответа — отвечаем без него.
      const stockLookup = await getStockLookup(ws.id, { sandbox: true }).catch(() => null)
      // Пользовательские инструменты агента — песочница показывает того же
      // агента, что увидит клиент: со всеми вебхуками владельца.
      const webhookTools = await agentWebhookTools(ws.id, agent.id).catch(() => [])

      return createAgentUIStreamResponse({
        agent: buildAgent({
          // Model follows the workspace PLAN (quota.planId), not the agent's
          // stored choice — higher plan, more capable model.
          model: getPlanModel(quota.planId),
          systemPrompt: composeSystemPrompt({
            ownPrompt: agent.systemPrompt,
            name: agent.name,
            language: agent.language,
            customerMessage: firstText,
            extraRules: outOfHoursRule(agent.hoursJson) ?? undefined,
          }),
          temperature: agent.temperature / 100, // DB stores 0..100
          workspaceId: ws.id,
          agentId: agent.id,
          webhookTools,
          // Склад (BILLZ), если подключён: песочница показывает то же, что клиент.
          stockLookup,
          ragEnabled: ragOn, // KB tool only if sources are ready
          knowledgeContext,
          // Песочница показывает то же, что увидит клиент: передачу человеку
          // (диалог песочницы появится в «Ждут вас») и пробелы базы знаний.
          conversationId: conversation.id,
          channel: "web",
          question: firstText,
        }),
        uiMessages,
        abortSignal: request.signal,
        messageMetadata: ({ part }) => (part.type === "start" ? { grounded } : undefined),
        onStepEnd: ({ usage }) => {
          tokensIn += usage.inputTokens ?? 0
          tokensOut += usage.outputTokens ?? 0
        },
        onFinish: async ({ responseMessage }) => {
          await persistMessage(conversation.id, "assistant", responseMessage.parts, {
            tokensIn,
            tokensOut,
          })
          await recordUsage(ws.id, "message", 1)
        },
      })
    },
    {
      auth: true,
      body: t.Object({
        agentId: t.String(),
        messages: t.Array(t.Any()),
        // Поле DefaultChatTransport: "submit-message" или "regenerate-message".
        trigger: t.Optional(t.String()),
      }),
    },
  )
