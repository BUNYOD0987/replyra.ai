import { db, schema } from "@replyra/db"
import {
  AmoError,
  decryptSecret,
  encryptSecret,
  parseAccount,
  validateAccount,
} from "@replyra/shared"
import { eq } from "drizzle-orm"

/**
 * amoCRM connection CRUD.
 *
 * Mirrors the Bitrix24 service deliberately: one connection per workspace,
 * validated against the live account before it is stored, and the credential
 * encrypted at rest. A connection that was never proved to work would show as
 * "connected" in the UI while every lead silently failed — the same lie the
 * Telegram bot connect flow was written to avoid.
 */

export type AmoConnectionPublic = {
  id: string
  subdomain: string
  domain: string
  agentId: string | null
  status: string
  createdAt: Date
}

const PUBLIC_FIELDS = {
  id: schema.amocrmConnections.id,
  subdomain: schema.amocrmConnections.subdomain,
  domain: schema.amocrmConnections.domain,
  agentId: schema.amocrmConnections.agentId,
  status: schema.amocrmConnections.status,
  createdAt: schema.amocrmConnections.createdAt,
}

export async function getConnection(workspaceId: string): Promise<AmoConnectionPublic | null> {
  const [row] = await db
    .select(PUBLIC_FIELDS)
    .from(schema.amocrmConnections)
    .where(eq(schema.amocrmConnections.workspaceId, workspaceId))
    .limit(1)
  return row ?? null
}

/** Decrypted credentials for the sync path. Never returned over HTTP. */
export async function getCredentials(
  workspaceId: string,
): Promise<{ subdomain: string; domain: string; token: string } | null> {
  const [row] = await db
    .select()
    .from(schema.amocrmConnections)
    .where(eq(schema.amocrmConnections.workspaceId, workspaceId))
    .limit(1)
  if (!row || row.status !== "active") return null
  return {
    subdomain: row.subdomain,
    domain: row.domain,
    token: decryptSecret(row.accessTokenEncrypted),
  }
}

/**
 * Connect an account. `account` is whatever the owner pasted — a subdomain, a
 * host, or a full URL — and the token is the long-lived key from their
 * amoCRM settings. Both are proved against the live account before anything is
 * written.
 */
export async function connect(
  workspaceId: string,
  agentId: string | null,
  account: string,
  token: string,
): Promise<AmoConnectionPublic> {
  const { subdomain, domain } = parseAccount(account)
  await validateAccount(subdomain, domain, token) // throws AmoError on a bad token

  const values = {
    workspaceId,
    agentId,
    subdomain,
    domain,
    accessTokenEncrypted: encryptSecret(token),
    status: "active",
    updatedAt: new Date(),
  }
  const [row] = await db
    .insert(schema.amocrmConnections)
    .values(values)
    .onConflictDoUpdate({ target: schema.amocrmConnections.workspaceId, set: values })
    .returning(PUBLIC_FIELDS)
  return row
}

/** true — подключение было и удалено; false — отключать было нечего. */
export async function disconnect(workspaceId: string): Promise<boolean> {
  const deleted = await db
    .delete(schema.amocrmConnections)
    .where(eq(schema.amocrmConnections.workspaceId, workspaceId))
    .returning({ id: schema.amocrmConnections.id })
  return deleted.length > 0
}

export { AmoError }
