import { randomBytes } from "node:crypto"
import { db, schema } from "@replyra/db"
import type { Widget } from "@replyra/db/schema"
import { and, eq } from "drizzle-orm"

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
): Promise<WidgetPublic> {
  // 32 hex chars of CSPRNG. The key is public, but it must still be
  // unguessable: knowing one lets a stranger spend the owner's message quota.
  const publicKey = `wk_${randomBytes(16).toString("hex")}`
  const [row] = await db
    .insert(schema.widgets)
    .values({ workspaceId, agentId, publicKey, ...init })
    .returning(PUBLIC_FIELDS)
  return row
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

/**
 * Is this browser allowed to use the widget?
 *
 * An empty allow-list means "any site" — correct while the owner is still
 * pasting the snippet, wrong once it is live, which is why the UI nags about
 * it. A non-empty list is matched by exact origin: a substring match would let
 * `shop.uz.attacker.com` through.
 */
/**
 * Приводит запись владельца к origin: «example.uz», «https://example.uz/»,
 * «http://example.uz/catalog» → «https://example.uz».
 *
 * Поле в кабинете свободное, без валидации и подсказок, а сравнение шло
 * строгим равенством строк. Владелец писал домен так, как привык, — и виджет
 * молча переставал отвечать на его же сайте с ответом 403, который посетитель
 * никогда не увидит.
 */
function toHost(raw: string): string | null {
  const v = raw.trim().replace(/\/+$/, "")
  if (!v) return null
  try {
    // Сравниваем по ХОСТУ, а не по origin: список владельца — это «мои
    // домены», а не «мои протоколы». Он вписывает example.uz или
    // http://example.uz/catalog по привычке, браузер присылает
    // https://example.uz — и при сравнении по origin виджет замолкал.
    // www-вариант того же домена схлопываем сюда же.
    const host = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`).host.toLowerCase()
    return host.startsWith("www.") ? host.slice(4) : host
  } catch {
    return null
  }
}

export function originAllowed(widget: Widget, origin: string | null): boolean {
  const allowed = widget.allowedOrigins
    .split(",")
    .map(toHost)
    .filter((h): h is string => Boolean(h))
  if (allowed.length === 0) return true
  if (!origin) return false
  const actual = toHost(origin)
  if (!actual) return false
  // Строгое равенство хостов: подстрочное сравнение пропустило бы
  // shop.uz.attacker.com.
  return allowed.includes(actual)
}
