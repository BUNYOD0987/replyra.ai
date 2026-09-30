import { randomBytes } from "node:crypto"
import { db, schema } from "@replyra/db"
import type { Widget } from "@replyra/db/schema"
import { and, eq, sql } from "drizzle-orm"

/**
 * Website chat widget: the one channel where the request arrives from a
 * stranger's browser with no platform in between.
 */

export type WidgetPublic = Pick<
  Widget,
  | "id"
  | "agentId"
  | "publicKey"
  | "allowedOrigins"
  | "greeting"
  | "accentColor"
  | "title"
  | "status"
  | "createdAt"
>

const PUBLIC_FIELDS = {
  id: schema.widgets.id,
  agentId: schema.widgets.agentId,
  publicKey: schema.widgets.publicKey,
  allowedOrigins: schema.widgets.allowedOrigins,
  greeting: schema.widgets.greeting,
  accentColor: schema.widgets.accentColor,
  title: schema.widgets.title,
  status: schema.widgets.status,
  createdAt: schema.widgets.createdAt,
}

export async function listWidgets(workspaceId: string): Promise<WidgetPublic[]> {
  return db
    .select(PUBLIC_FIELDS)
    .from(schema.widgets)
    .where(eq(schema.widgets.workspaceId, workspaceId))
}

export async function createWidget(
  workspaceId: string,
  agentId: string,
  init: Partial<Pick<Widget, "allowedOrigins" | "greeting" | "accentColor" | "title">> = {},
  q: Pick<typeof db, "insert"> = db,
): Promise<WidgetPublic> {
  // 32 hex chars of CSPRNG. The key is public, but it must still be
  // unguessable: knowing one lets a stranger spend the owner's message quota.
  const publicKey = `wk_${randomBytes(16).toString("hex")}`
  const [row] = await q
    .insert(schema.widgets)
    .values({ workspaceId, agentId, publicKey, ...init })
    .returning(PUBLIC_FIELDS)
  return row
}

/** Ключ advisory-блокировки виджетов (4217 — заявки на тариф, 4218 — агенты). */
const WIDGET_CREATE_LOCK = 4219

/**
 * Виджет для агента — один на агента: число виджетов ограничено через число
 * агентов, а те — тарифом. Проверка «уже есть» и вставка идут под блокировкой
 * на агента, иначе четыре параллельных POST /widgets все видели пустоту и
 * создавали четыре виджета. Внутри транзакции — только tx (см.
 * createAgentWithinLimit: запрос через общий пул при занятом соединении
 * вешает API под нагрузкой).
 *
 * @returns null, если у агента уже есть виджет.
 */
export async function createAgentWidget(
  workspaceId: string,
  agentId: string,
  init: Partial<Pick<Widget, "allowedOrigins" | "greeting" | "accentColor" | "title">> = {},
): Promise<WidgetPublic | null> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(${WIDGET_CREATE_LOCK}::int, hashtext(${agentId}))`,
    )
    const [existing] = await tx
      .select({ id: schema.widgets.id })
      .from(schema.widgets)
      .where(and(eq(schema.widgets.workspaceId, workspaceId), eq(schema.widgets.agentId, agentId)))
      .limit(1)
    if (existing) return null
    return createWidget(workspaceId, agentId, init, tx)
  })
}

export async function updateWidget(
  workspaceId: string,
  id: string,
  patch: Partial<Pick<Widget, "allowedOrigins" | "greeting" | "accentColor" | "title" | "status">>,
): Promise<WidgetPublic | null> {
  const [row] = await db
    .update(schema.widgets)
    .set(patch)
    .where(and(eq(schema.widgets.id, id), eq(schema.widgets.workspaceId, workspaceId)))
    .returning(PUBLIC_FIELDS)
  return row ?? null
}

/** @returns false, если виджета с таким id у этого воркспейса нет. */
export async function deleteWidget(workspaceId: string, id: string): Promise<boolean> {
  const rows = await db
    .delete(schema.widgets)
    .where(and(eq(schema.widgets.id, id), eq(schema.widgets.workspaceId, workspaceId)))
    .returning({ id: schema.widgets.id })
  return rows.length > 0
}

/** Resolve a widget by its public key. Read on EVERY message, deliberately:
 *  deleting or pausing a widget has to stop it immediately, not eventually. */
export async function getWidgetByKey(publicKey: string): Promise<Widget | null> {
  const [row] = await db
    .select()
    .from(schema.widgets)
    .where(eq(schema.widgets.publicKey, publicKey))
    .limit(1)
  return row ?? null
}

// Разбор списка доменов и решение о доступе живут отдельно, без клиента базы:
// их делят рантайм виджета и сохранение в кабинете (см. widget-origins.ts).
export { originAllowed, parseAllowedOrigins } from "./widget-origins"
