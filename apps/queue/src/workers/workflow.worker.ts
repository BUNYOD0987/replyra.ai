import {
  NO_KNOWLEDGE_DIRECTIVE,
  buildKnowledgeContext,
  composeSystemPrompt,
  generateAgentReply,
  outOfHoursRule,
} from "@replyra/ai"
import { db, schema } from "@replyra/db"
import {
  QUEUE,
  type WorkflowExecutePayload,
  getQueue,
  workflowExecutePayload,
} from "@replyra/queues"
import {
  MAX_WORKFLOW_STEPS,
  type WorkflowNode,
  clampDelaySeconds,
  evaluateCondition,
  interpolateTemplate,
  nextNodeIds,
  parseWorkflowGraph,
  safeFetch,
} from "@replyra/shared"
import type { Job } from "bullmq"
import { and, eq } from "drizzle-orm"
import { loadConversationHistory, saveConversationMessage } from "../services/conversation"
import { alertOwner } from "../services/owner-alerts"
import { getWorkspaceModel, isWithinQuota } from "../services/quota"

/**
 * Workflow runtime: interprets the builder's saved graph for one inbound
 * customer message.
 *
 * Execution model — one job = one uninterrupted segment of a run:
 *   - The inbound channel worker enqueues the trigger job (start node).
 *   - A `delay` node re-enqueues the SAME payload as a BullMQ delayed job with
 *     `resumeNodeId`/`runId`/`vars`/`stepBase` — resume state travels in the
 *     payload; `workflow_runs`/`workflow_run_steps` only observe.
 *   - Every side effect is idempotent under BullMQ retries: message saves and
 *     outbound enqueues key on `wf:<jobId>:<nodeId>`, run rows on a
 *     deterministic id, step logs on unique (runId, seq).
 *
 * Branching: a condition node takes edge[0] on true, edge[1] on false (the
 * builder's single-handle edges carry no labels — array order is the
 * convention, documented in @replyra/shared workflow.ts).
 */

const outboundQueueFor = {
  telegram: QUEUE.telegramOutbound,
  instagram: QUEUE.instagramOutbound,
  whatsapp: QUEUE.whatsappOutbound,
} as const

function outboundPayloadFor(d: WorkflowExecutePayload, text: string, withCsat = false) {
  const t = d.target
  switch (t.channel) {
    case "telegram":
      // Carry the carrier through unchanged — a run triggered from the owner's
      // personal account must answer from it, not fall back to a bot.
      return {
        botId: t.botId,
        accountId: t.accountId,
        ...(t.businessConnectionId ? { businessConnectionId: t.businessConnectionId } : {}),
        chatId: t.chatId,
        conversationId: d.conversationId,
        text,
        // Оценка — только после живого ответа агента, не после шаблонных
        // сообщений сценария: иначе кнопки в каждом письме и шум вместо сигнала.
        ...(withCsat && !t.accountId
          ? {
              inlineKeyboard: [
                [
                  { text: "👍", callbackData: `csat:${d.conversationId}:1` },
                  { text: "👎", callbackData: `csat:${d.conversationId}:-1` },
                ],
              ] as const,
            }
          : {}),
      }
    case "instagram":
      return {
        accountId: t.accountId,
        recipientId: t.recipientId,
        ...(t.commentId ? { commentId: t.commentId } : {}),
        conversationId: d.conversationId,
        text,
      }
    case "whatsapp":
      return { accountId: t.accountId, toPhone: t.toPhone, conversationId: d.conversationId, text }
  }
}

const DETAIL_MAX = 500
const HTTP_RESPONSE_MAX = 2000

async function logStep(
  runId: string,
  seq: number,
  node: WorkflowNode,
  status: "ok" | "error" | "skipped",
  detail?: string,
): Promise<void> {
  await db
    .insert(schema.workflowRunSteps)
    .values({
      runId,
      seq,
      nodeId: node.id,
      nodeType: node.type,
      status,
      detail: detail?.slice(0, DETAIL_MAX),
    })
    .onConflictDoNothing({
      target: [schema.workflowRunSteps.runId, schema.workflowRunSteps.seq],
    })
}

async function finishRun(
  runId: string,
  status: "completed" | "failed",
  error?: string,
): Promise<void> {
  await db
    .update(schema.workflowRuns)
    .set({ status, error: error ?? null, finishedAt: new Date() })
    .where(eq(schema.workflowRuns.id, runId))
}

// Локальная заглушка промпта удалена: она была захардкожена на узбекский и
// ничего не знала ни про язык агента, ни про язык клиента. Сценарий отвечал
// по-узбекски человеку, который писал по-русски, — тогда как прямой путь
// давно использует общий defaultAgentSystemPrompt с определением языка.

export async function processWorkflow(job: Job): Promise<{ ok: true }> {
  const d = workflowExecutePayload.parse(job.data)
  // Node-scoped dedupe keys make every send idempotent under BullMQ retries.
  // Колоны из webhook-производных id (`wf-tg:<uuid>:<upd>`) заменяются: BullMQ
  // валидирует кастомные jobId — двоеточия разрешены только при РОВНО трёх
  // сегментах, а `wf:wf-tg:<uuid>:<upd>:<node>` кидал бы «Custom Id cannot
  // contain :» на каждом вебхучном запуске. Замена детерминирована, so retry
  // dedupe survives.
  const jobKey = `wf:${String(job.id).replaceAll(":", "_")}`
  const runId = d.runId ?? `wfrun:${job.id}`

  const [wf] = await db
    .select()
    .from(schema.workflows)
    .where(eq(schema.workflows.id, d.workflowId))
    .limit(1)
  // Disabled/deleted between enqueue and execution — drop. The inbound job
  // already returned, so there is no direct-path fallback for this message;
  // an explicit off-switch mid-flight means "stop auto-replying".
  if (!wf || !wf.enabled) return { ok: true }

  // Диалог мог уйти оператору, пока сегмент ждал в отложенной очереди: нода
  // «Задержка» ставит продолжение на минуты и часы вперёд. Раньше статус
  // диалога при возобновлении не проверялся вовсе — человек уже вёл разговор
  // сам, а бот через час дописывал свою реплику поверх. Для клиента это
  // выглядит как два разных собеседника в одном чате.
  const [conv] = await db
    .select({ status: schema.conversations.status })
    .from(schema.conversations)
    .where(eq(schema.conversations.id, d.conversationId))
    .limit(1)
  if (conv?.status === "handoff") return { ok: true }

  // Run row: deterministic id so a retried job reuses it (no phantom runs).
  // The update after covers the retry-after-failure case (failed → running).
  await db
    .insert(schema.workflowRuns)
    .values({
      id: runId,
      workflowId: wf.id,
      workspaceId: d.workspaceId,
      conversationId: d.conversationId,
      channel: d.target.channel,
      status: "running",
    })
    .onConflictDoNothing({ target: schema.workflowRuns.id })
  await db
    .update(schema.workflowRuns)
    .set({ status: "running" })
    .where(eq(schema.workflowRuns.id, runId))

  const parsed = parseWorkflowGraph(wf.nodesJson, wf.edgesJson)
  if (!parsed.ok) {
    await finishRun(runId, "failed", `graph: ${parsed.error}`)
    return { ok: true }
  }
  const graph = parsed.graph

  const vars: Record<string, string> = { text: d.text, ...d.vars }
  let seq = d.stepBase
  let currentId: string | undefined = d.resumeNodeId ?? graph.startId

  try {
    while (currentId) {
      if (seq >= MAX_WORKFLOW_STEPS) {
        await finishRun(runId, "failed", "step budget exceeded (cycle in graph?)")
        return { ok: true }
      }
      const node = graph.nodes.get(currentId)
      if (!node) {
        await finishRun(runId, "failed", `missing node ${currentId}`)
        return { ok: true }
      }
      seq += 1

      let status: "ok" | "error" | "skipped" = "ok"
      let detail: string | undefined
      let branch: number | undefined
      let suspended = false
      let halt: "completed" | undefined

      switch (node.type) {
        case "start":
          break

        case "finish":
          halt = "completed"
          break

        case "ai": {
          // Same quota semantics as the direct path: over the monthly
          // allowance → no AI reply. The whole run ends (nothing should be
          // auto-sent past the gate).
          if (!(await isWithinQuota(d.workspaceId))) {
            status = "skipped"
            detail = "quota exceeded"
            halt = "completed"
            break
          }
          const [agent] = await db
            .select()
            .from(schema.agents)
            .where(
              and(eq(schema.agents.id, d.agentId), eq(schema.agents.workspaceId, d.workspaceId)),
            )
            .limit(1)
          if (!agent) {
            status = "error"
            detail = "agent removed"
            halt = "completed"
            break
          }
          // Knowledge tool only if the workspace has a ready source.
          const [kb] = await db
            .select({ id: schema.knowledgeSources.id })
            .from(schema.knowledgeSources)
            .where(
              and(
                eq(schema.knowledgeSources.workspaceId, d.workspaceId),
                eq(schema.knowledgeSources.status, "ready"),
              ),
            )
            .limit(1)
          const history = await loadConversationHistory(d.conversationId)
          // Node prompt overrides the agent's; model always follows the plan
          // (the builder's model dropdown predates plan-tied models and is
          // deliberately ignored).
          const prompt = node.config.prompt?.trim()
          // Тот же путь, что и у прямого ответа: выжимка из базы знаний
          // ищется заранее (слабые модели не зовут инструмент сами), а
          // системный промпт по умолчанию знает про язык агента и язык
          // клиента. Раньше AI-нода отвечала общими словами и по-узбекски —
          // сценарий работал заметно хуже обычного автоответа.
          const customerText = String(vars.text ?? "")
          const knowledgeContext = kb
            ? await buildKnowledgeContext({
                workspaceId: d.workspaceId,
                query: customerText,
              }).catch(() => NO_KNOWLEDGE_DIRECTIVE)
            : NO_KNOWLEDGE_DIRECTIVE
          const reply = await generateAgentReply(
            {
              model: await getWorkspaceModel(d.workspaceId),
              systemPrompt: composeSystemPrompt({
                ownPrompt: prompt || agent.systemPrompt,
                name: agent.name,
                language: agent.language,
                customerMessage: customerText,
                // Магазин закрыт — агент признаёт это, но всё равно отвечает.
                extraRules: outOfHoursRule(agent.hoursJson) ?? undefined,
              }),
              temperature: agent.temperature / 100,
              workspaceId: d.workspaceId,
              agentId: d.agentId,
              ragEnabled: Boolean(kb),
              knowledgeContext,
              // Передача человеку (requestHuman) и пробелы базы знаний — как
              // у прямого ответа.
              conversationId: d.conversationId,
              channel: d.target.channel,
              question: customerText,
            },
            history,
          )
          // Deliver the canonical persisted text (see saveConversationMessage).
          const saved = await saveConversationMessage(d.conversationId, "assistant", reply.text, {
            tokensIn: reply.usage.inputTokens,
            tokensOut: reply.usage.outputTokens,
            dedupeKey: `${jobKey}:${node.id}`,
          })
          await db
            .insert(schema.usageEvents)
            .values({
              workspaceId: d.workspaceId,
              kind: "message",
              qty: 1,
              dedupeKey: `${jobKey}:${node.id}`,
            })
            .onConflictDoNothing({ target: schema.usageEvents.dedupeKey })
          await getQueue(outboundQueueFor[d.target.channel]).add(
            "outbound",
            outboundPayloadFor(d, saved.text, true),
            { jobId: `${jobKey}:${node.id}` },
          )
          vars.aiText = saved.text
          detail = saved.text
          // Агент передал диалог человеку — то же оповещение, что у узла
          // «Оператору».
          if (reply.handedOff) {
            const [who] = await db
              .select({ name: schema.conversations.contactName })
              .from(schema.conversations)
              .where(eq(schema.conversations.id, d.conversationId))
              .limit(1)
            await alertOwner({
              kind: "handoff",
              workspaceId: d.workspaceId,
              conversationId: d.conversationId,
              botId: d.target.channel === "telegram" ? (d.target.botId ?? null) : null,
              senderChatId: d.target.channel === "telegram" ? d.target.chatId : undefined,
              contactName: who?.name ?? null,
              text: customerText,
            })
          }
          break
        }

        case "message": {
          const text = interpolateTemplate(node.config.text ?? "", vars).trim()
          if (!text) {
            // Guard the chunkText("") class of bugs: an empty send burns
            // provider retries for nothing.
            status = "skipped"
            detail = "empty text"
            break
          }
          const saved = await saveConversationMessage(d.conversationId, "assistant", text, {
            dedupeKey: `${jobKey}:${node.id}`,
          })
          await getQueue(outboundQueueFor[d.target.channel]).add(
            "outbound",
            outboundPayloadFor(d, saved.text),
            { jobId: `${jobKey}:${node.id}` },
          )
          detail = saved.text
          break
        }

        case "condition": {
          const result = evaluateCondition(node.config.expression ?? "", {
            text: vars.text ?? d.text,
            aiText: vars.aiText,
          })
          branch = result ? 0 : 1
          detail = `${result} → edge[${branch}]`
          break
        }

        case "delay": {
          const seconds = clampDelaySeconds(node.config.seconds)
          const [next] = nextNodeIds(graph, node.id)
          if (seconds === 0) {
            status = "skipped"
            detail = "invalid seconds — continuing without delay"
            break
          }
          if (!next) {
            detail = `${seconds}s, no continuation — run ends`
            break
          }
          const continuation: WorkflowExecutePayload = {
            ...d,
            runId,
            resumeNodeId: next,
            vars,
            stepBase: seq,
          }
          // Deterministic jobId: a retried segment can't schedule a second
          // continuation.
          await getQueue(QUEUE.workflow).add("resume", continuation, {
            delay: seconds * 1000,
            // delay-<node>, не delay:<node> — четвёртый сегмент валидацию не пройдёт.
            jobId: `${jobKey}:delay-${node.id}`,
          })
          await db
            .update(schema.workflowRuns)
            .set({ status: "waiting" })
            .where(eq(schema.workflowRuns.id, runId))
          detail = `${seconds}s → ${next}`
          suspended = true
          break
        }

        case "action":
        case "api":
        case "webhook": {
          const url = node.config.url?.trim()
          if (!url) {
            status = "skipped"
            detail = "no url"
            break
          }
          // webhook is a fixed fire-and-forget POST; action/api honour the
          // configured method.
          const method =
            node.type === "webhook" ? "POST" : (node.config.method ?? "POST").toUpperCase()
          const body =
            method === "GET" || method === "HEAD"
              ? undefined
              : JSON.stringify({
                  event: "workflow.node",
                  nodeId: node.id,
                  workspaceId: d.workspaceId,
                  agentId: d.agentId,
                  conversationId: d.conversationId,
                  channel: d.target.channel,
                  text: vars.text ?? d.text,
                  aiText: vars.aiText ?? null,
                })
          try {
            // safeFetch = SSRF-guarded (private ranges blocked, IP pinned,
            // 15s timeout, 10MB cap) — required for user-supplied URLs.
            const buf = await safeFetch(url, 3, {
              method,
              headers: { "content-type": "application/json" },
              body,
            })
            if (node.type !== "webhook") {
              vars.apiResponse = new TextDecoder().decode(buf).slice(0, HTTP_RESPONSE_MAX)
            }
            detail = `${method} ${url} ok`
          } catch (err) {
            // Best-effort: an integration hiccup must not kill the customer
            // flow — log and walk on.
            status = "error"
            detail = `${method} ${url} → ${err instanceof Error ? err.message : String(err)}`
          }
          break
        }

        case "handoff": {
          // Human takes over: inbound workers stop auto-replying to this
          // conversation while status is "handoff".
          await db
            .update(schema.conversations)
            .set({ status: "handoff" })
            .where(eq(schema.conversations.id, d.conversationId))
          // …и человек об этом узнаёт сразу, а не заглянув в кабинет.
          const [who] = await db
            .select({ name: schema.conversations.contactName })
            .from(schema.conversations)
            .where(eq(schema.conversations.id, d.conversationId))
            .limit(1)
          await alertOwner({
            kind: "handoff",
            workspaceId: d.workspaceId,
            conversationId: d.conversationId,
            botId: d.target.channel === "telegram" ? (d.target.botId ?? null) : null,
            senderChatId: d.target.channel === "telegram" ? d.target.chatId : undefined,
            contactName: who?.name ?? null,
            text: d.text,
          })
          detail = node.config.department ? `→ ${node.config.department}` : "→ human"
          break
        }

        default:
          // Unknown node (newer builder than engine) — walk through it.
          status = "skipped"
          detail = `unknown type "${node.type}"`
      }

      await logStep(runId, seq, node, status, detail)
      if (halt) {
        await finishRun(runId, halt)
        return { ok: true }
      }
      if (suspended) return { ok: true } // continuation job owns the rest
      const targets = nextNodeIds(graph, node.id)
      currentId = branch !== undefined ? targets[branch] : targets[0]
    }

    await finishRun(runId, "completed")
    return { ok: true }
  } catch (err) {
    // Unexpected failure (DB/AI outage). Mark the run and rethrow so BullMQ
    // retries the segment — all side effects are dedupe-keyed, so a retry
    // resumes cleanly without double sends.
    await finishRun(runId, "failed", err instanceof Error ? err.message : String(err)).catch(
      () => {},
    )
    throw err
  }
}
