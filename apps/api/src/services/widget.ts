import { randomBytes } from "node:crypto"
import { db, schema } from "@replyra/db"
import type { Widget } from "@replyra/db/schema"
import { and, desc, eq, sql } from "drizzle-orm"
import { textFromParts } from "./conversations"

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
  // Формат ключа до запроса: нулевой байт или другой мусор валит запрос в
  // Postgres ошибкой кодировки (500 на каждый сканер с мусорным :key).
  if (!/^wk_[0-9a-f]{32}$/.test(publicKey)) return null
  const [row] = await db
    .select()
    .from(schema.widgets)
    .where(eq(schema.widgets.publicKey, publicKey))
    .limit(1)
  return row ?? null
}

/** Сколько последних реплик виджет показывает посетителю после загрузки страницы. */
export const WIDGET_HISTORY_LIMIT = 30

export type WidgetHistoryMessage = { role: "user" | "assistant"; text: string }

/**
 * Переписка посетителя с виджетом — чтобы она переживала F5 и переход по
 * страницам сайта.
 *
 * Раньше после каждой загрузки страницы окно показывало одно приветствие, а
 * сервер продолжал тот же диалог: sessionId живёт в localStorage посетителя,
 * и бот помнил, о чём говорили, а человек этого уже не видел. На сайте
 * магазина каждый переход к товару стирал чат.
 *
 * Диалог ищется ровно так же, как его находит POST /message: воркспейс,
 * агент этого виджета, канал и sessionId. Соседний виджет на том же сайте
 * делит с этим localStorage, но чужую переписку не получит.
 */
export async function listWidgetHistory(
  widget: Pick<Widget, "workspaceId" | "agentId">,
  sessionId: string,
  limit = WIDGET_HISTORY_LIMIT,
): Promise<WidgetHistoryMessage[]> {
  const [conv] = await db
    .select({ id: schema.conversations.id })
    .from(schema.conversations)
    .where(
      and(
        eq(schema.conversations.workspaceId, widget.workspaceId),
        eq(schema.conversations.agentId, widget.agentId),
        eq(schema.conversations.channel, "widget"),
        eq(schema.conversations.externalChatId, sessionId),
      ),
    )
    .limit(1)
  if (!conv) return []

  // Последние, а не первые: длинный разговор должен открываться там, где
  // посетитель остановился. Разворачиваем обратно в хронологический порядок.
  const rows = await db
    .select({ role: schema.messages.role, partsJson: schema.messages.partsJson })
    .from(schema.messages)
    .where(eq(schema.messages.conversationId, conv.id))
    .orderBy(desc(schema.messages.createdAt))
    .limit(limit)

  return rows
    .reverse()
    .map((m) => ({
      role: m.role === "user" ? ("user" as const) : ("assistant" as const),
      text: textFromParts(m.partsJson),
    }))
    .filter((m) => m.text.trim() !== "")
}

// Разбор списка доменов и решение о доступе живут отдельно, без клиента базы:
// их делят рантайм виджета и сохранение в кабинете (см. widget-origins.ts).
export { originAllowed, parseAllowedOrigins } from "./widget-origins"
