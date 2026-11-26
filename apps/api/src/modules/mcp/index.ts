import { randomUUID } from "node:crypto"
import { db, schema } from "@replyra/db"
import { QUEUE, getQueue, studioJobPayload } from "@replyra/queues"
import { STUDIO_MODELS, getStudioModel, isStudioReady } from "@replyra/shared"
import { and, desc, eq } from "drizzle-orm"
import { Elysia, t } from "elysia"
import { authenticateApiKey } from "../../services/api-keys"
import { getConversation, listConversations } from "../../services/conversations"
import { OperatorError, resumeAgent, sendOperatorReply } from "../../services/operator"
import { listOrders, setOrderStatus } from "../../services/orders"

/**
 * MCP (Model Context Protocol) — управление аккаунтом Replyra из внешних
 * ассистентов: Claude (Custom Connector), ChatGPT (Developer Mode), Cursor
 * и любого MCP-клиента.
 *
 * Транспорт: Streamable HTTP (POST /mcp, JSON-RPC 2.0). Ответ на POST —
 * единственное SSE-событие `message` (так ждёт официальный SDK), или
 * application/json, если клиент просит только JSON.
 *
 * Аутентификация: `Authorization: Bearer rra_…` — те же ключи Developer API,
 * что и для /api/v1 (services/api-keys.ts). Отозванный ключ MCP отключает
 * мгновенно, создания ключей не дублируем.
 *
 * Все инструменты скоупятся воркспейсом ключа — чужие диалоги и заказы
 * недостижимы так же, как из кабинета.
 */

const PROTOCOL_VERSION = "2025-06-18"
const SERVER_INFO = { name: "replyra", title: "Replyra", version: "1.0.0" }

/* ── Инструменты ── */

type ToolDef = {
  name: string
  description: string
  inputSchema: {
    type: "object"
    properties: Record<string, unknown>
    required?: string[]
  }
}

const TOOLS: ToolDef[] = [
  {
    name: "conversations_list",
    description:
      "Последние диалоги с клиентами (Telegram/Instagram/WhatsApp/веб-чат): кто пишет, канал, последнее сообщение. Показывай их, когда владелец спрашивает про клиентов или переписку.",
    inputSchema: {
      type: "object",
      properties: {
        limit: { type: "integer", description: "Сколько диалогов вернуть (1-50, по умолчанию 20)" },
      },
    },
  },
  {
    name: "conversation_get",
    description: "Полная переписка одного диалога по его id.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string", description: "id диалога из conversations_list" } },
      required: ["id"],
    },
  },
  {
    name: "conversation_reply",
    description:
      "Написать клиенту в диалог от имени владельца. ВНИМАНИЕ: после этого диалог переходит в режим «захвата» — AI-агент замолкает, пока владелец явно не вернёт его (conversation_resume). Сообщай об этом.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "id диалога" },
        text: { type: "string", description: "Текст сообщения клиенту" },
      },
      required: ["id", "text"],
    },
  },
  {
    name: "conversation_resume",
    description: "Вернуть диалог AI-агенту после ручного ответа.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string", description: "id диалога" } },
      required: ["id"],
    },
  },
  {
    name: "orders_list",
    description: "Последние заказы: товары, суммы, статусы.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "orders_set_status",
    description: "Сменить статус заказа (new → confirmed → shipped → done / cancelled).",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "id заказа" },
        status: {
          type: "string",
          enum: ["new", "confirmed", "shipped", "done", "cancelled"],
        },
      },
      required: ["id", "status"],
    },
  },
  {
    name: "studio_models",
    description:
      "Модели AI-студии: видео из фото/текста, картинки, редактирование фото. Возвращает допустимые длительности и форматы кадра.",
    inputSchema: {
      type: "object",
      properties: {
        locale: { type: "string", enum: ["ru", "en", "uz"], description: "Язык названий моделей" },
      },
    },
  },
  {
    name: "studio_upload_image",
    description:
      "Загрузить исходное фото для студии (data URL base64: data:image/jpeg;base64,…). Вернёт URL, который передаётся в studio_generate.",
    inputSchema: {
      type: "object",
      properties: { dataUrl: { type: "string", description: "data URL с фото (≤5 МБ)" } },
      required: ["dataUrl"],
    },
  },
  {
    name: "studio_generate",
    description:
      "Запустить генерацию в AI-студии: видео из фото или текста, картинка, правка фото.",
    inputSchema: {
      type: "object",
      properties: {
        model: { type: "string", description: "id модели из studio_models" },
        prompt: { type: "string", description: "Что сгенерировать" },
        imageUrl: {
          type: "string",
          description: "URL фото (из studio_upload_image), нужен моделям «из фото»",
        },
        duration: { type: "string", description: "Длительность, если модель её поддерживает" },
        aspectRatio: { type: "string", description: "Формат кадра, если модель поддерживает" },
        negativePrompt: {
          type: "string",
          description: "Чего быть не должно (не для всех моделей)",
        },
      },
      required: ["model", "prompt"],
    },
  },
  {
    name: "studio_jobs",
    description: "Последние генерации студии со статусами и ссылками на результат.",
    inputSchema: {
      type: "object",
      properties: {
        limit: { type: "integer", description: "Сколько вернуть (1-50, по умолчанию 20)" },
      },
    },
  },
]

/* ── Реализация инструментов ── */

async function runTool(
  workspaceId: string,
  name: string,
  args: Record<string, unknown>,
): Promise<{ ok: true; data: unknown } | { ok: false; error: string }> {
  switch (name) {
    case "conversations_list": {
      const limit = Math.min(Math.max(Number(args.limit ?? 20) || 20, 1), 50)
      const rows = await listConversations(workspaceId, limit, 0, {})
      return {
        ok: true,
        data: rows.map((r) => ({
          id: r.id,
          contact: r.contactName ?? "—",
          channel: r.channel,
          agent: r.agentName,
          closed: r.closed,
          messages: r.messageCount,
          lastMessage: r.lastMessage,
          lastMessageAt: r.lastMessageAt,
        })),
      }
    }
    case "conversation_get": {
      const conv = await getConversation(workspaceId, String(args.id ?? ""))
      if (!conv) return { ok: false, error: "Диалог не найден" }
      return {
        ok: true,
        data: {
          id: conv.conversation.id,
          contact: conv.conversation.contactName,
          channel: conv.conversation.channel,
          closed: conv.conversation.closed,
          messages: conv.messages.map((m) => ({
            role: m.role,
            operator: m.operator || undefined,
            text: m.text,
            at: m.createdAt,
          })),
        },
      }
    }
    case "conversation_reply": {
      const text = String(args.text ?? "").trim()
      if (!text) return { ok: false, error: "Пустой текст" }
      if (text.length > 4000) return { ok: false, error: "Сообщение длиннее 4000 символов" }
      try {
        await sendOperatorReply(workspaceId, String(args.id ?? ""), text)
      } catch (e) {
        if (e instanceof OperatorError) {
          return {
            ok: false,
            error:
              e.code === "conversation_not_found"
                ? "Диалог не найден"
                : "Канал недоступен для ответа",
          }
        }
        throw e
      }
      return { ok: true, data: { sent: true, handoff: true } }
    }
    case "conversation_resume": {
      try {
        await resumeAgent(workspaceId, String(args.id ?? ""))
      } catch (e) {
        if (e instanceof OperatorError) return { ok: false, error: "Диалог не найден" }
        throw e
      }
      return { ok: true, data: { resumed: true } }
    }
    case "orders_list": {
      const rows = await listOrders(workspaceId)
      return {
        ok: true,
        data: rows.map((o) => ({
          id: o.id,
          items: o.items,
          total: null,
          status: o.status,
          createdAt: o.createdAt,
        })),
      }
    }
    case "orders_set_status": {
      const row = await setOrderStatus(
        workspaceId,
        String(args.id ?? ""),
        String(args.status ?? "") as "new",
      )
      if (!row) return { ok: false, error: "Заказ не найден" }
      return { ok: true, data: { id: row.id, status: row.status } }
    }
    case "studio_models": {
      if (!isStudioReady()) return { ok: false, error: "Студия пока не подключена" }
      const loc = (["ru", "en", "uz"] as const).includes(args.locale as "ru")
        ? (args.locale as "ru" | "en" | "uz")
        : "ru"
      return {
        ok: true,
        data: STUDIO_MODELS.map((m) => ({
          id: m.id,
          kind: m.kind,
          tab: m.tab,
          name: m.label[loc],
          needsImage: m.needsImage,
          durations: m.durations,
          aspectRatios: m.aspectRatios,
          supportsNegative: m.supportsNegative,
        })),
      }
    }
    case "studio_upload_image": {
      if (!isStudioReady()) return { ok: false, error: "Студия пока не подключена" }
      const dataUrl = String(args.dataUrl ?? "")
      const sep = dataUrl.indexOf(",")
      const meta = sep >= 0 ? dataUrl.slice(0, sep) : ""
      const b64 = sep >= 0 ? dataUrl.slice(sep + 1) : dataUrl
      const mime = /data:([^;]+)/.exec(meta)?.[1] ?? ""
      if (!["image/jpeg", "image/png", "image/webp"].includes(mime)) {
        return { ok: false, error: "Нужен data URL JPEG/PNG/WebP" }
      }
      if (Math.floor((b64.length * 3) / 4) > 5 * 1024 * 1024) {
        return { ok: false, error: "Фото больше 5 МБ" }
      }
      const [row] = await db
        .insert(schema.studioImages)
        .values({ workspaceId, mime, blobBase64: b64 })
        .returning()
      const base = process.env.API_URL ?? "http://localhost:3002"
      return { ok: true, data: { url: `${base.replace(/\/+$/, "")}/studio/images/${row.id}` } }
    }
    case "studio_generate": {
      if (!isStudioReady()) return { ok: false, error: "Студия пока не подключена" }
      const model = getStudioModel(String(args.model ?? ""))
      if (!model) return { ok: false, error: "Неизвестная модель — посмотри studio_models" }
      const prompt = String(args.prompt ?? "").trim()
      if (prompt.length < 3) return { ok: false, error: "Опиши, что нужно получить" }
      let imageUrl: string | null = null
      if (model.needsImage) {
        const raw = String(args.imageUrl ?? "")
        const imageId = raw.split("/").pop() ?? ""
        const [image] = await db
          .select()
          .from(schema.studioImages)
          .where(
            and(
              eq(schema.studioImages.id, imageId),
              eq(schema.studioImages.workspaceId, workspaceId),
            ),
          )
          .limit(1)
        if (!image) {
          return { ok: false, error: "Модели нужно фото: сначала studio_upload_image" }
        }
        imageUrl = raw
      }
      const duration = String(args.duration ?? "")
      const aspectRatio = String(args.aspectRatio ?? "")
      const [job] = await db
        .insert(schema.studioJobs)
        .values({
          workspaceId,
          kind: model.kind,
          model: model.id,
          prompt,
          negativePrompt:
            model.supportsNegative && String(args.negativePrompt ?? "").trim()
              ? String(args.negativePrompt).trim()
              : null,
          aspectRatio: model.aspectRatios.includes(aspectRatio) ? aspectRatio : null,
          durationSec: model.durations.includes(duration) ? Number(duration) : null,
          imageUrl,
        })
        .returning()
      const payload = studioJobPayload.parse({ jobId: job.id })
      await getQueue(QUEUE.video).add("generate", payload, { jobId: job.id })
      return {
        ok: true,
        data: {
          jobId: job.id,
          status: job.status,
          hint: "Результат появится в studio_jobs через несколько минут",
        },
      }
    }
    case "studio_jobs": {
      const limit = Math.min(Math.max(Number(args.limit ?? 20) || 20, 1), 50)
      const rows = await db
        .select()
        .from(schema.studioJobs)
        .where(eq(schema.studioJobs.workspaceId, workspaceId))
        .orderBy(desc(schema.studioJobs.createdAt))
        .limit(limit)
      return {
        ok: true,
        data: rows.map((j) => ({
          jobId: j.id,
          model: j.model,
          status: j.status,
          prompt: j.prompt,
          resultUrl: j.resultUrl ?? undefined,
          error: j.error ?? undefined,
          createdAt: j.createdAt,
        })),
      }
    }
    default:
      return { ok: false, error: `Неизвестный инструмент: ${name}` }
  }
}

/* ── Транспорт JSON-RPC ── */

function rpcResult(id: unknown, result: unknown) {
  return { jsonrpc: "2.0", id, result }
}
function rpcError(id: unknown, code: number, message: string) {
  return { jsonrpc: "2.0", id, error: { code, message } }
}

function sseResponse(payload: unknown, sessionId: string | null) {
  const body = `event: message\ndata: ${JSON.stringify(payload)}\n\n`
  return new Response(body, {
    status: 200,
    headers: {
      "content-type": "text/event-stream",
      "cache-control": "no-store",
      ...(sessionId ? { "mcp-session-id": sessionId } : {}),
    },
  })
}

export const mcpModule = new Elysia({ prefix: "/mcp", tags: ["mcp"] })
  .post(
    "/",
    async ({ request, body, set }) => {
      const auth = await authenticateApiKey(request.headers.get("authorization") ?? undefined)
      if (!auth) {
        set.status = 401
        return {
          jsonrpc: "2.0",
          id: null,
          error: { code: -32001, message: "Нужен ключ rra_… в Authorization: Bearer" },
        }
      }

      const req = body as {
        jsonrpc?: string
        id?: unknown
        method?: string
        params?: { name?: string; arguments?: Record<string, unknown> }
      }
      const isNotification = req.id === undefined || req.id === null
      const sessionId = request.headers.get("mcp-session-id") ?? randomUUID()

      switch (req.method) {
        case "initialize": {
          const result = {
            protocolVersion: PROTOCOL_VERSION,
            capabilities: { tools: { listChanged: false } },
            serverInfo: SERVER_INFO,
            instructions:
              "Replyra — AI-ассистент магазина. Здесь можно смотреть диалоги с клиентами и отвечать им, вести заказы и запускать генерации в AI-студии. Всё в рамках одного магазина.",
          }
          return isNotification
            ? new Response(null, { status: 202, headers: { "mcp-session-id": sessionId } })
            : sseResponse(rpcResult(req.id, result), sessionId)
        }
        // Клиент подтвердил инициализацию — ответ не нужен.
        case "notifications/initialized":
          return new Response(null, { status: 202, headers: { "mcp-session-id": sessionId } })
        case "ping":
          return sseResponse(rpcResult(req.id, {}), sessionId)
        case "tools/list":
          return sseResponse(rpcResult(req.id, { tools: TOOLS }), sessionId)
        case "tools/call": {
          const name = req.params?.name ?? ""
          const args = req.params?.arguments ?? {}
          try {
            const outcome = await runTool(auth.workspaceId, name, args)
            if (!outcome.ok) {
              return sseResponse(
                rpcResult(req.id, {
                  content: [{ type: "text", text: `Ошибка: ${outcome.error}` }],
                  isError: true,
                }),
                sessionId,
              )
            }
            return sseResponse(
              rpcResult(req.id, {
                content: [{ type: "text", text: JSON.stringify(outcome.data, null, 2) }],
              }),
              sessionId,
            )
          } catch (e) {
            return sseResponse(
              rpcResult(req.id, {
                content: [
                  {
                    type: "text",
                    text: `Внутренняя ошибка: ${e instanceof Error ? e.message : "unknown"}`,
                  },
                ],
                isError: true,
              }),
              sessionId,
            )
          }
        }
        default:
          set.status = 400
          return rpcError(req.id ?? null, -32601, `Метод не поддерживается: ${req.method}`)
      }
    },
    { parse: "json", body: t.Any() },
  )
  // GET /mcp (серверные стримы) не поддерживаем — SSE-стрим клиенту не нужен.
  .get("/", ({ set }) => {
    set.status = 405
    return new Response(null, { status: 405 })
  })
  .delete("/", ({ set }) => new Response(null, { status: 204 }))
