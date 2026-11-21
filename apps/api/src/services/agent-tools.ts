import { db, schema } from "@replyra/db"
import { and, asc, eq } from "drizzle-orm"

/**
 * Пользовательские инструменты агента — HTTP-вебхуки (см. schema/agent-tools.ts
 * и packages/ai/src/tools/webhook.ts).
 *
 * Имя инструмента становится именем функции модели, поэтому жёстко валидируется:
 * [a-zA-Z0-9_-], до 64 символов. URL — только http(s); заголовки и параметры —
 * валидные JSON-объекты. Лимит на агента — 10: инструменты сажают в промпт и
 * контекст, и десяток свободных форм уже мешают модели выбирать.
 */
const TOOLS_PER_AGENT = 10
const NAME_RE = /^[a-zA-Z0-9_-]{1,64}$/

export type AgentToolInput = {
  name: string
  description: string
  method?: string
  url: string
  headersJson?: string | null
  parametersJson?: string | null
  enabled?: boolean
}

/** Валидировать ввод владельца; возвращает строку ошибки или null. */
export function validateAgentToolInput(
  input: Partial<AgentToolInput>,
  partial: boolean,
): string | null {
  const isAbsent = (v: unknown) => v === undefined
  if (input.name !== undefined || !partial) {
    if (typeof input.name !== "string" || !NAME_RE.test(input.name)) return "invalid_name"
  }
  if (input.description !== undefined || !partial) {
    const d = input.description
    if (typeof d !== "string" || d.trim().length < 3 || d.length > 1000)
      return "invalid_description"
  }
  if (input.url !== undefined || !partial) {
    const u = input.url
    if (typeof u !== "string" || !/^https?:\/\/\S+$/.test(u) || u.length > 2000)
      return "invalid_url"
  }
  if (input.method !== undefined) {
    const m = input.method
    if (m !== "GET" && m !== "POST") return "invalid_method"
  }
  for (const key of ["headersJson", "parametersJson"] as const) {
    const v = input[key]
    if (v === undefined || v === null) continue
    if (typeof v !== "string" || v.length > 8000) return `invalid_${key}`
    try {
      const parsed = JSON.parse(v) as unknown
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed))
        return `invalid_${key}`
    } catch {
      return `invalid_${key}`
    }
    // Параметры, если заданы, обязаны быть JSON Schema-объектом с type: object —
    // иначе конвертер инструмента молча откатится на свободную форму, а владелец
    // не поймёт, почему модель берёт параметры не те.
    if (key === "parametersJson") {
      const parsed = JSON.parse(v) as { type?: unknown }
      if (parsed.type !== "object") return "invalid_parametersJson"
    }
  }
  if (input.enabled !== undefined && typeof input.enabled !== "boolean") return "invalid_enabled"
  return null
}

export async function listAgentTools(workspaceId: string, agentId: string) {
  return db
    .select()
    .from(schema.agentTools)
    .where(
      and(eq(schema.agentTools.workspaceId, workspaceId), eq(schema.agentTools.agentId, agentId)),
    )
    .orderBy(asc(schema.agentTools.createdAt))
}

export async function getAgentTool(workspaceId: string, agentId: string, toolId: string) {
  const rows = await db
    .select()
    .from(schema.agentTools)
    .where(
      and(
        eq(schema.agentTools.workspaceId, workspaceId),
        eq(schema.agentTools.agentId, agentId),
        eq(schema.agentTools.id, toolId),
      ),
    )
    .limit(1)
  return rows[0] ?? null
}

export async function createAgentTool(
  workspaceId: string,
  agentId: string,
  input: AgentToolInput,
): Promise<
  { ok: true; tool: typeof schema.agentTools.$inferSelect } | { ok: false; error: string }
> {
  const total = await countAgentTools(workspaceId, agentId)
  if (total >= TOOLS_PER_AGENT) return { ok: false, error: "tool_limit_reached" }

  const duplicate = await db
    .select({ id: schema.agentTools.id })
    .from(schema.agentTools)
    .where(
      and(
        eq(schema.agentTools.workspaceId, workspaceId),
        eq(schema.agentTools.agentId, agentId),
        eq(schema.agentTools.name, input.name),
      ),
    )
    .limit(1)
  if (duplicate[0]) return { ok: false, error: "duplicate_name" }

  const [tool] = await db
    .insert(schema.agentTools)
    .values({
      workspaceId,
      agentId,
      name: input.name,
      description: input.description,
      method: input.method ?? "POST",
      url: input.url,
      headersJson: input.headersJson ?? null,
      parametersJson: input.parametersJson ?? null,
      enabled: input.enabled ?? true,
    })
    .returning()
  return { ok: true, tool }
}

async function countAgentTools(workspaceId: string, agentId: string): Promise<number> {
  const rows = await db
    .select({ id: schema.agentTools.id })
    .from(schema.agentTools)
    .where(
      and(eq(schema.agentTools.workspaceId, workspaceId), eq(schema.agentTools.agentId, agentId)),
    )
  return rows.length
}

export async function updateAgentTool(
  workspaceId: string,
  agentId: string,
  toolId: string,
  input: Partial<AgentToolInput>,
): Promise<typeof schema.agentTools.$inferSelect | null> {
  const values: Partial<typeof schema.agentTools.$inferInsert> = { updatedAt: new Date() }
  if (input.name !== undefined) values.name = input.name
  if (input.description !== undefined) values.description = input.description
  if (input.method !== undefined) values.method = input.method
  if (input.url !== undefined) values.url = input.url
  if (input.headersJson !== undefined) values.headersJson = input.headersJson
  if (input.parametersJson !== undefined) values.parametersJson = input.parametersJson
  if (input.enabled !== undefined) values.enabled = input.enabled
  const [tool] = await db
    .update(schema.agentTools)
    .set(values)
    .where(
      and(
        eq(schema.agentTools.workspaceId, workspaceId),
        eq(schema.agentTools.agentId, agentId),
        eq(schema.agentTools.id, toolId),
      ),
    )
    .returning()
  return tool ?? null
}

export async function deleteAgentTool(workspaceId: string, agentId: string, toolId: string) {
  const [tool] = await db
    .delete(schema.agentTools)
    .where(
      and(
        eq(schema.agentTools.workspaceId, workspaceId),
        eq(schema.agentTools.agentId, agentId),
        eq(schema.agentTools.id, toolId),
      ),
    )
    .returning()
  return tool ?? null
}
