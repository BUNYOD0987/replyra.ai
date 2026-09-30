import { db, schema } from "@replyra/db"
import type { Bitrix24Connection } from "@replyra/db/schema"
import {
  type B24Lead,
  type B24LeadFields,
  createLead as b24CreateLead,
  listLeads as b24ListLeads,
  decryptSecret,
  encryptSecret,
  validateWebhook,
} from "@replyra/shared"
import { and, eq } from "drizzle-orm"

export class Bitrix24Error extends Error {
  constructor(public code: string) {
    super(code)
    this.name = "Bitrix24Error"
  }
}

/** Extract the portal base URL from a webhook URL for display. */
function portalFromWebhook(url: string): string {
  try {
    const u = new URL(url)
    return `${u.protocol}//${u.host}`
  } catch {
    return url
  }
}

/** Validate the webhook, then store it encrypted. Returns the new connection. */
export async function connectPortal(
  workspaceId: string,
  agentId: string | null,
  webhookUrl: string,
): Promise<Bitrix24Connection> {
  // Validate before storing anything — throws on bad URL / no access.
  try {
    await validateWebhook(webhookUrl)
  } catch {
    throw new Bitrix24Error("invalid_webhook")
  }

  // Upsert: one connection per workspace (unique index).
  const existing = await db
    .select()
    .from(schema.bitrix24Connections)
    .where(eq(schema.bitrix24Connections.workspaceId, workspaceId))
    .limit(1)

  if (existing[0]) {
    const [row] = await db
      .update(schema.bitrix24Connections)
      .set({
        agentId,
        portalUrl: portalFromWebhook(webhookUrl),
        webhookUrlEncrypted: encryptSecret(webhookUrl),
        updatedAt: new Date(),
      })
      .where(eq(schema.bitrix24Connections.id, existing[0].id))
      .returning()
    return row
  }

  const [row] = await db
    .insert(schema.bitrix24Connections)
    .values({
      workspaceId,
      agentId,
      portalUrl: portalFromWebhook(webhookUrl),
      webhookUrlEncrypted: encryptSecret(webhookUrl),
      status: "active",
    })
    .returning()
  return row
}

export async function getConnection(workspaceId: string): Promise<Bitrix24Connection | null> {
  const rows = await db
    .select()
    .from(schema.bitrix24Connections)
    .where(eq(schema.bitrix24Connections.workspaceId, workspaceId))
    .limit(1)
  return rows[0] ?? null
}

/** Decrypt the webhook URL for a workspace (used by lead sync + lead listing). */
export async function getWebhookUrl(workspaceId: string): Promise<string | null> {
  const conn = await getConnection(workspaceId)
  if (!conn) return null
  return decryptSecret(conn.webhookUrlEncrypted)
}

/** true — подключение было и удалено; false — в этом воркспейсе такого нет. */
export async function deleteConnection(
  workspaceId: string,
  connectionId: string,
): Promise<boolean> {
  const deleted = await db
    .delete(schema.bitrix24Connections)
    .where(
      and(
        eq(schema.bitrix24Connections.id, connectionId),
        eq(schema.bitrix24Connections.workspaceId, workspaceId),
      ),
    )
    .returning({ id: schema.bitrix24Connections.id })
  return deleted.length > 0
}

/* ── Lead operations (delegate REST to @replyra/shared) ──────────── */

export async function createLead(webhookUrl: string, fields: B24LeadFields): Promise<string> {
  return b24CreateLead(webhookUrl, fields)
}

export async function listLeads(webhookUrl: string, limit = 50): Promise<B24Lead[]> {
  return b24ListLeads(webhookUrl, limit)
}
