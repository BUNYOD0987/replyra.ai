import { db, schema } from "@replyra/db"
import type { WhatsappAccount } from "@replyra/db/schema"
import { decryptSecret, encryptSecret, generateWebhookSecret } from "@replyra/shared"
import { and, eq } from "drizzle-orm"
import {
  META_GRAPH,
  META_OAUTH_REDIRECT_URL,
  buildMetaOAuthUrl,
  exchangeForLongLivedToken,
  exchangeCodeForToken as metaExchange,
} from "./meta"

export class WhatsappError extends Error {
  constructor(public code: string) {
    super(code)
    this.name = "WhatsappError"
  }
}

/* ── OAuth (delegates to the shared Meta service) ───────────────── */

const WA_SCOPES = "whatsapp_business_messaging,whatsapp_business_management"

/** WhatsApp OAuth URL. Note: WA uses its own callback path. */
export function buildOAuthUrl(state: string): string {
  // WhatsApp reuses the same FB app but a distinct callback route.
  const redirect =
    process.env.WHATSAPP_OAUTH_REDIRECT_URL ??
    `${process.env.API_URL ?? "http://localhost:3002"}/whatsapp/oauth/callback`
  return buildMetaOAuthUrl(WA_SCOPES, redirect, state)
}

/** Exchange the OAuth code for a LONG-lived user token (~60 days).
 *  Wraps the two-step exchange: code → short-lived → long-lived. */
export async function exchangeCodeForToken(code: string): Promise<{
  accessToken: string
}> {
  const redirect =
    process.env.WHATSAPP_OAUTH_REDIRECT_URL ??
    `${process.env.API_URL ?? "http://localhost:3002"}/whatsapp/oauth/callback`
  try {
    const { accessToken: shortLived } = await metaExchange(code, redirect)
    // Upgrade to long-lived so the stored token doesn't expire in ~1h.
    const longLived = await exchangeForLongLivedToken(shortLived)
    return { accessToken: longLived }
  } catch {
    throw new WhatsappError("token_exchange_failed")
  }
}

/** Fetch the WhatsApp Business phone numbers the token can access. */
type WabaPhone = {
  id: string // phone_number_id
  display_phone_number: string
  verified_name?: string
}

export async function listPhoneNumbers(userAccessToken: string): Promise<
  Array<{
    phoneNumberId: string
    displayNumber: string
    verifiedName: string | null
    wabaId: string | null
  }>
> {
  // First resolve the WABA id from the user's businesses.
  const wabaUrl = `${META_GRAPH}/debug_token?input_token=${userAccessToken}&access_token=${userAccessToken}`
  const debug = await fetch(wabaUrl)
    .then((r) => r.json())
    .catch(() => ({ error: true }))

  // Walk granular_scopes to find the WABA id (whatsapp_business_management).
  let wabaId: string | null = null
  const scopes = (debug?.data?.granular_scopes ?? []) as Array<{
    scope: string
    target_ids?: string[]
  }>
  for (const s of scopes) {
    if (s.scope === "whatsapp_business_management" && s.target_ids?.length) {
      wabaId = s.target_ids[0]
      break
    }
  }
  if (!wabaId) {
    throw new WhatsappError("no_waba_found")
  }

  const phonesUrl = `${META_GRAPH}/${wabaId}/phone_numbers?access_token=${userAccessToken}`
  const res = await fetch(phonesUrl)
    .then((r) => r.json())
    .catch(() => ({ error: true }))
  if ("error" in res || !res.data) {
    throw new WhatsappError("phones_fetch_failed")
  }
  const phones = res.data as WabaPhone[]
  return phones.map((p) => ({
    phoneNumberId: p.id,
    displayNumber: p.display_phone_number,
    verifiedName: p.verified_name ?? null,
    wabaId,
  }))
}

/* ── Send API ───────────────────────────────────────────────────── */

/** Send a text message via the WhatsApp Cloud API. Throws on non-2xx so the
 *  worker's retry/backoff handles it. */
export async function sendWhatsAppMessage(
  phoneNumberId: string,
  toPhone: string,
  text: string,
  accessToken: string,
): Promise<void> {
  const res = await fetch(`${META_GRAPH}/${phoneNumberId}/messages`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: toPhone,
      type: "text",
      text: { body: text, preview_url: false },
    }),
  })
  if (!res.ok) {
    const body = await res.text().catch(() => "")
    throw new Error(`whatsapp send failed (${res.status}): ${body}`)
  }
}

/* ── CRUD ───────────────────────────────────────────────────────── */

export async function connectAccount(
  workspaceId: string,
  agentId: string | null,
  phoneNumberId: string,
  displayNumber: string | null,
  wabaId: string | null,
  accessToken: string,
): Promise<WhatsappAccount> {
  const [row] = await db
    .insert(schema.whatsappAccounts)
    .values({
      workspaceId,
      agentId,
      wabaPhoneNumberId: phoneNumberId,
      displayPhoneNumber: displayNumber,
      wabaId,
      accessTokenEncrypted: encryptSecret(accessToken),
      verifyToken: generateWebhookSecret(),
      status: "active",
    })
    .returning()
  return row
}

/** Field-mapped on purpose: the row carries `accessTokenEncrypted` and the
 *  plaintext `verifyToken`, and `select()` sent both to the browser. */
export type WhatsappAccountPublic = Pick<
  WhatsappAccount,
  "id" | "wabaPhoneNumberId" | "displayPhoneNumber" | "agentId" | "status" | "createdAt"
>

export async function listAccounts(workspaceId: string): Promise<WhatsappAccountPublic[]> {
  return db
    .select({
      id: schema.whatsappAccounts.id,
      wabaPhoneNumberId: schema.whatsappAccounts.wabaPhoneNumberId,
      displayPhoneNumber: schema.whatsappAccounts.displayPhoneNumber,
      agentId: schema.whatsappAccounts.agentId,
      status: schema.whatsappAccounts.status,
      createdAt: schema.whatsappAccounts.createdAt,
    })
    .from(schema.whatsappAccounts)
    .where(eq(schema.whatsappAccounts.workspaceId, workspaceId))
}

/** Resolve which workspace+agent an incoming message belongs to. Meta routes
 *  WhatsApp by the recipient's phone_number_id (metadata.phone_number_id). */
export async function getAccountByPhoneNumberId(
  phoneNumberId: string,
): Promise<WhatsappAccount | null> {
  const rows = await db
    .select()
    .from(schema.whatsappAccounts)
    .where(
      and(
        eq(schema.whatsappAccounts.wabaPhoneNumberId, phoneNumberId),
        eq(schema.whatsappAccounts.status, "active"),
      ),
    )
    .limit(1)
  return rows[0] ?? null
}

export async function deleteAccount(workspaceId: string, accountId: string): Promise<void> {
  await db
    .delete(schema.whatsappAccounts)
    .where(
      and(
        eq(schema.whatsappAccounts.id, accountId),
        eq(schema.whatsappAccounts.workspaceId, workspaceId),
      ),
    )
}

// META_OAUTH_REDIRECT_URL is re-exported for the IG service; keep the import
// used here so the bundler doesn't drop it in case the IG import path changes.
void META_OAUTH_REDIRECT_URL
