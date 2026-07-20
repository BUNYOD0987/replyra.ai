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

export async function deleteWidget(workspaceId: string, id: string): Promise<void> {
  await db
    .delete(schema.widgets)
    .where(and(eq(schema.widgets.id, id), eq(schema.widgets.workspaceId, workspaceId)))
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
export function originAllowed(widget: Widget, origin: string | null): boolean {
  const allowed = widget.allowedOrigins
    .split(",")
    .map((o) => o.trim().replace(/\/+$/, ""))
    .filter(Boolean)
  if (allowed.length === 0) return true
  if (!origin) return false
  return allowed.includes(origin.replace(/\/+$/, ""))
}
