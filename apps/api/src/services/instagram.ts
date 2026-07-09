import { and, eq } from "drizzle-orm";
import { db, schema } from "@linza/db";
import type { InstagramAccount } from "@linza/db/schema";
import {
  decryptSecret,
  encryptSecret,
  generateWebhookSecret,
} from "@linza/shared";
import { createHmac, timingSafeEqual } from "node:crypto";

const GRAPH = "https://graph.facebook.com/v21.0";

// Needed to build the Facebook OAuth authorize URL and verify Meta's webhook
// signature (X-Hub-Signature-256 = HMAC-SHA256 of the raw body with the app
// secret). Both live in .env — see .env.example.
const APP_ID = process.env.FB_APP_ID ?? "";
const APP_SECRET = process.env.FB_APP_SECRET ?? "";
const REDIRECT_URL =
  process.env.IG_OAUTH_REDIRECT_URL ??
  "http://localhost:3002/instagram/oauth/callback";

export class InstagramError extends Error {
  constructor(public code: string) {
    super(code);
    this.name = "InstagramError";
  }
}

/* ── OAuth ──────────────────────────────────────────────────────── */

/** Build the Facebook OAuth authorize URL the browser is redirected to.
 *  Scopes: pages_show_list (pick a Page), instagram_basic + instagram_manage_messages.
 *  `state` carries the signed workspace id so the callback knows who started the flow. */
export function buildOAuthUrl(workspaceId: string, state: string): string {
  const params = new URLSearchParams({
    client_id: APP_ID,
    redirect_uri: REDIRECT_URL,
    response_type: "code",
    scope: "pages_show_list,instagram_basic,instagram_manage_messages,pages_messaging",
    state,
  });
  // `state` encodes workspaceId so the callback can scope the new account.
  void workspaceId;
  return `https://www.facebook.com/v21.0/dialog/oauth?${params}`;
}

/** Exchange the OAuth code for a short-lived user access token. */
export async function exchangeCodeForToken(code: string): Promise<{
  accessToken: string;
}> {
  const url = `${GRAPH}/oauth/access_token?${new URLSearchParams({
    client_id: APP_ID,
    client_secret: APP_SECRET,
    redirect_uri: REDIRECT_URL,
    code,
  })}`;
  const res = await fetch(url).then((r) => r.json()).catch(() => ({ error: true }));
  if ("error" in res || !res.access_token) {
    throw new InstagramError("token_exchange_failed");
  }
  return { accessToken: res.access_token };
}

/** List the Pages the user manages, with their connected IG business account. */
type PageWithIg = {
  id: string;
  name: string;
  access_token: string;
  instagram_business_account?: { id: string; username?: string };
};

export async function listPagesWithInstagram(
  userAccessToken: string,
): Promise<Array<{
  pageId: string;
  pageName: string;
  pageAccessToken: string;
  igUserId: string;
  igUsername: string | null;
}>> {
  const url = `${GRAPH}/me/accounts?fields=id,name,access_token,instagram_business_account{id,username}&access_token=${userAccessToken}`;
  const res = await fetch(url).then((r) => r.json()).catch(() => ({ error: true }));
  if ("error" in res || !res.data) {
    throw new InstagramError("pages_fetch_failed");
  }
  const pages = res.data as PageWithIg[];
  // Only Pages that have a linked IG business account can receive/send DMs.
  return pages
    .filter((p) => p.instagram_business_account?.id)
    .map((p) => ({
      pageId: p.id,
      pageName: p.name,
      pageAccessToken: p.access_token,
      igUserId: p.instagram_business_account!.id,
      igUsername: p.instagram_business_account!.username ?? null,
    }));
}

/* ── Subscription (enable webhook on the Page) ──────────────────── */

/** Subscribe the App to the Page so Meta delivers message webhooks. */
export async function subscribeAppToPage(
  pageId: string,
  pageAccessToken: string,
): Promise<void> {
  const res = await fetch(`${GRAPH}/${pageId}/subscribed_apps`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      access_token: pageAccessToken,
      subscribed_fields: "messages,messaging_postbacks",
    }),
  })
    .then((r) => r.json())
    .catch(() => ({ error: true }));
  if ("error" in res || res.success === false) {
    throw new InstagramError("subscribe_failed");
  }
}

/* ── CRUD ───────────────────────────────────────────────────────── */

/** Validate the Page token via Graph API, store everything encrypted, and
 *  subscribe the App to the Page. Returns the created account row. */
export async function connectAccount(
  workspaceId: string,
  agentId: string | null,
  pageAccessToken: string,
  pageId: string,
  igUserId: string,
  igUsername: string | null,
): Promise<InstagramAccount> {
  // Validate the token before storing anything.
  const me = await fetch(
    `${GRAPH}/${pageId}?fields=id,name&access_token=${pageAccessToken}`,
  )
    .then((r) => r.json())
    .catch(() => ({ error: true }));
  if ("error" in me || !me.id) throw new InstagramError("invalid_token");

  await subscribeAppToPage(pageId, pageAccessToken);

  const [row] = await db
    .insert(schema.instagramAccounts)
    .values({
      workspaceId,
      agentId,
      igUserId,
      igUsername,
      pageId,
      accessTokenEncrypted: encryptSecret(pageAccessToken),
      verifyToken: generateWebhookSecret(),
      status: "active",
    })
    .returning();
  return row;
}

export async function listAccounts(
  workspaceId: string,
): Promise<InstagramAccount[]> {
  return db
    .select()
    .from(schema.instagramAccounts)
    .where(eq(schema.instagramAccounts.workspaceId, workspaceId));
}

/** Used by the webhook to resolve which workspace+agent an incoming DM belongs
 *  to. Meta routes by the recipient IG user id. */
export async function getAccountByIgUserId(
  igUserId: string,
): Promise<InstagramAccount | null> {
  const rows = await db
    .select()
    .from(schema.instagramAccounts)
    .where(
      and(
        eq(schema.instagramAccounts.igUserId, igUserId),
        eq(schema.instagramAccounts.status, "active"),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

export async function deleteAccount(
  workspaceId: string,
  accountId: string,
): Promise<void> {
  const [row] = await db
    .select()
    .from(schema.instagramAccounts)
    .where(
      and(
        eq(schema.instagramAccounts.id, accountId),
        eq(schema.instagramAccounts.workspaceId, workspaceId),
      ),
    )
    .limit(1);
  if (!row) return;
  // Best-effort unsubscribe; ignore failures (token may already be revoked).
  const token = decryptSecret(row.accessTokenEncrypted);
  await fetch(`${GRAPH}/${row.pageId}/subscribed_apps?access_token=${token}`, {
    method: "DELETE",
  }).catch(() => {});
  await db
    .delete(schema.instagramAccounts)
    .where(
      and(
        eq(schema.instagramAccounts.id, accountId),
        eq(schema.instagramAccounts.workspaceId, workspaceId),
      ),
    );
}

/* ── Webhook signature verification (X-Hub-Signature-256) ───────── */

/** Verify Meta's HMAC-SHA256 signature of the raw request body.
 *  `signature` is the full header value, e.g. "sha256=<hex>". */
export function verifyMetaSignature(rawBody: string, signature: string): boolean {
  if (!APP_SECRET) return false;
  const expected = signature.startsWith("sha256=")
    ? signature.slice(7)
    : signature;
  const hmac = createHmac("sha256", APP_SECRET).update(rawBody).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(hmac);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
