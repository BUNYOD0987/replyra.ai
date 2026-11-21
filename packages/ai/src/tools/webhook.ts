import { db, schema } from "@replyra/db"
import { tool } from "ai"
import { type ToolSet, jsonSchema } from "ai"
import { and, eq } from "drizzle-orm"

/**
 * Пользовательский инструмент агента — HTTP-вебхук.
 *
 * Владелец описывает внешний эндпоинт (URL, метод, заголовки, JSON Schema
 * параметров) в кабинете, модель сама решает, когда его позвать: спросить
 * остатки в таблице Google, записать бронь в свою CRM, проверить трек-номер.
 * Это то самое «Google Sheets, ваш CRM и любой HTTP webhook», что Zowy
 * перечисляет в чат-тарифе — только у нас инструменты задаются владельцем
 * свободно и привязаны к конкретному агенту.
 *
 * Исполнение: fetch без редиректов, 15-секундный таймаут, ответ усечён до
 * 4000 символов — длинный HTML-ответ сжёг бы контекст модели. Ошибку сети
 * отдаём модели строкой, а не броском: пусть ответит клиенту честно, а не
 * уронит весь ход.
 */

const WEBHOOK_TIMEOUT_MS = 15_000
const MAX_RESULT_CHARS = 4_000

/** Определение инструмента, как оно хранится в agent_tools. */
export type WebhookToolDef = {
  name: string
  description: string
  method: string
  url: string
  headersJson: string | null
  parametersJson: string | null
  enabled: boolean
}

/** Инструменты воркспейса для одного агента. Сбой чтения — пустой список. */
export async function agentWebhookTools(
  workspaceId: string,
  agentId: string,
): Promise<WebhookToolDef[]> {
  try {
    const rows = await db
      .select()
      .from(schema.agentTools)
      .where(
        and(
          eq(schema.agentTools.workspaceId, workspaceId),
          eq(schema.agentTools.agentId, agentId),
          eq(schema.agentTools.enabled, true),
        ),
      )
    return rows.map((r) => ({
      name: r.name,
      description: r.description,
      method: r.method,
      url: r.url,
      headersJson: r.headersJson,
      parametersJson: r.parametersJson,
      enabled: true,
    }))
  } catch (err) {
    console.error("[ai] не удалось прочитать agent_tools", err)
    return []
  }
}

/** Распарсить заголовки владельца; мусор игнорируем, не роняя ход. */
function parseHeaders(raw: string | null): Record<string, string> {
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>
    const out: Record<string, string> = {}
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === "string") out[k] = v
    }
    return out
  } catch {
    return {}
  }
}

/** JSON Schema параметров владельца или свободная форма (пустой объект). */
function parameterSchema(raw: string | null) {
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>
      if (parsed && parsed.type === "object") return jsonSchema<Record<string, unknown>>(parsed)
    } catch (err) {
      console.warn("[ai] параметры вебхука не JSON Schema — свободная форма", err)
    }
  }
  return jsonSchema<Record<string, unknown>>({ type: "object", properties: {} })
}

/** Собрать ai-tool из определения владельца. Имя уже проверено на сборке. */
export function webhookTool(
  def: WebhookToolDef,
  ctx: { conversationId?: string | null; channel?: string },
) {
  const headers = parseHeaders(def.headersJson)
  return tool({
    description: def.description,
    inputSchema: parameterSchema(def.parametersJson),
    execute: async (params: Record<string, unknown>) => {
      try {
        const body = JSON.stringify({
          // Контекст диалога всегда идёт с запросом: владельцу по нему видно,
          // кто и о чём спрашивал, даже если модель параметры не дала.
          conversationId: ctx.conversationId ?? null,
          channel: ctx.channel ?? null,
          ...params,
        })
        const res = await fetch(def.url, {
          method: def.method,
          headers: { "Content-Type": "application/json", ...headers },
          body,
          signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
          redirect: "error",
        })
        const text = await res.text()
        const truncated =
          text.length > MAX_RESULT_CHARS ? `${text.slice(0, MAX_RESULT_CHARS)}…[усечено]` : text
        return { status: res.status, body: truncated }
      } catch (err) {
        return { error: err instanceof Error ? err.message : "webhook failed" }
      }
    },
  })
}

/**
 * Дополнить ToolSet инструментами-вебхуками агента. Имена из кабинета уже
 * валидированы, но вызовы каналов не всегда идут через сервис, поэтому здесь
 * ещё раз фильтруем: имя — ключ функции модели, невалидный ключ уронит ход.
 */
export function attachWebhookTools(
  tools: ToolSet,
  defs: WebhookToolDef[],
  ctx: { conversationId?: string | null; channel?: string },
) {
  for (const def of defs) {
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(def.name)) continue
    if (tools[def.name]) continue // не перекрываем системные инструменты
    tools[def.name] = webhookTool(def, ctx)
  }
}
