import { db, schema } from "@replyra/db"
import type { InstagramAccount } from "@replyra/db/schema"
import { decryptSecret, encryptSecret, generateWebhookSecret } from "@replyra/shared"
import { and, eq, or } from "drizzle-orm"
import {
  InstagramLoginError,
  buildInstagramLoginUrl,
  connectWithInstagramCode,
  igLoginEnabled,
  subscribeInstagramMessages,
  unsubscribeInstagramMessages,
} from "./instagram-login"
import {
  META_GRAPH,
  META_OAUTH_REDIRECT_URL,
  buildMetaOAuthUrl,
  exchangeForLongLivedToken,
  exchangeCodeForToken as metaExchange,
} from "./meta"

export class InstagramError extends Error {
  constructor(public code: string) {
    super(code)
    this.name = "InstagramError"
  }
}

/* ── OAuth (delegates to the shared Meta service) ───────────────── */

const IG_SCOPES = "pages_show_list,instagram_basic,instagram_manage_messages,pages_messaging"

/** Адрес входа: через Instagram, если заданы его ключи, иначе через Facebook.
 *  `state` — одноразовый ключ, привязка к воркспейсу хранится на сервере. */
export function buildOAuthUrl(_workspaceId: string, state: string): string {
  if (igLoginEnabled()) return buildInstagramLoginUrl(META_OAUTH_REDIRECT_URL, state)
  return buildMetaOAuthUrl(IG_SCOPES, META_OAUTH_REDIRECT_URL, state)
}

/**
 * Вход через Instagram: код → токен и профиль → подписка на сообщения →
 * запись аккаунта без страницы Facebook (page_id пуст — по нему отправка
 * и отключение идут через graph.instagram.com).
 */
export async function connectInstagramLoginAccount(
  workspaceId: string,
  agentId: string | null,
  code: string,
): Promise<InstagramAccount> {
  let acc: Awaited<ReturnType<typeof connectWithInstagramCode>>
  try {
    acc = await connectWithInstagramCode(code, META_OAUTH_REDIRECT_URL)
    await subscribeInstagramMessages(acc.accessToken)
  } catch (e) {
    // Только свои коды: причина уходит в адрес редиректа, текст чужой ошибки там не нужен.
    throw new InstagramError(e instanceof InstagramLoginError ? e.code : "oauth_failed")
  }
  const token = encryptSecret(acc.accessToken)
  const [row] = await db
    .insert(schema.instagramAccounts)
    .values({
      workspaceId,
      agentId,
      igUserId: acc.igUserId,
      igAppUserId: acc.igAppUserId,
      igUsername: acc.igUsername,
      pageId: null,
      accessTokenEncrypted: token,
      tokenExpiresAt: acc.expiresAt,
      verifyToken: generateWebhookSecret(),
      status: "active",
    })
    .onConflictDoUpdate({
      target: [schema.instagramAccounts.workspaceId, schema.instagramAccounts.igUserId],
      set: {
        agentId,
        igAppUserId: acc.igAppUserId,
        igUsername: acc.igUsername,
        pageId: null,
        accessTokenEncrypted: token,
        tokenExpiresAt: acc.expiresAt,
        status: "active",
        updatedAt: new Date(),
      },
    })
    .returning()
  return row
}

/** Exchange the OAuth code for a LONG-lived user token (~60 days).
 *  Wraps the two-step exchange: code → short-lived → long-lived. */
export async function exchangeCodeForToken(code: string): Promise<{
  accessToken: string
}> {
  try {
    const { accessToken: shortLived } = await metaExchange(code, META_OAUTH_REDIRECT_URL)
    // Upgrade to long-lived so the stored Page token doesn't expire in ~1h.
    const longLived = await exchangeForLongLivedToken(shortLived)
    return { accessToken: longLived }
  } catch {
    throw new InstagramError("token_exchange_failed")
  }
}

/** List the Pages the user manages, with their connected IG business account. */
type PageWithIg = {
  id: string
  name: string
  access_token: string
  instagram_business_account?: { id: string; username?: string }
}

export async function listPagesWithInstagram(userAccessToken: string): Promise<
  Array<{
    pageId: string
    pageName: string
    pageAccessToken: string
    igUserId: string
    igUsername: string | null
  }>
> {
  const url = `${META_GRAPH}/me/accounts?fields=id,name,access_token,instagram_business_account{id,username}&access_token=${userAccessToken}`
  const res = await fetch(url)
    .then((r) => r.json())
    .catch(() => ({ error: true }))
  if ("error" in res || !res.data) {
    throw new InstagramError("pages_fetch_failed")
  }
  const pages = res.data as PageWithIg[]
  // Only Pages that have a linked IG business account can receive/send DMs.
  return pages
    .filter(
      (p): p is PageWithIg & { instagram_business_account: { id: string; username?: string } } =>
        Boolean(p.instagram_business_account?.id),
    )
    .map((p) => ({
      pageId: p.id,
      pageName: p.name,
      pageAccessToken: p.access_token,
      igUserId: p.instagram_business_account.id,
      igUsername: p.instagram_business_account.username ?? null,
    }))
}

/* ── Subscription (enable webhook on the Page) ──────────────────── */

/** Subscribe the App to the Page so Meta delivers message webhooks. */
export async function subscribeAppToPage(pageId: string, pageAccessToken: string): Promise<void> {
  const res = await fetch(`${META_GRAPH}/${pageId}/subscribed_apps`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      access_token: pageAccessToken,
      subscribed_fields: "messages,messaging_postbacks",
    }),
  })
    .then((r) => r.json())
    .catch(() => ({ error: true }))
  if ("error" in res || res.success === false) {
    throw new InstagramError("subscribe_failed")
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
  const me = await fetch(`${META_GRAPH}/${pageId}?fields=id,name&access_token=${pageAccessToken}`)
    .then((r) => r.json())
    .catch(() => ({ error: true }))
  if ("error" in me || !me.id) throw new InstagramError("invalid_token")

  await subscribeAppToPage(pageId, pageAccessToken)

  // Reconnecting an already-linked account must refresh it, not explode on the
  // (workspaceId, igUserId) unique index — a bare insert surfaced to the user
  // as a generic "oauth_failed" with no way forward.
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
    .onConflictDoUpdate({
      target: [schema.instagramAccounts.workspaceId, schema.instagramAccounts.igUserId],
      set: {
        agentId,
        igUsername,
        pageId,
        accessTokenEncrypted: encryptSecret(pageAccessToken),
        status: "active",
      },
    })
    .returning()
  return row
}

/** Field-mapped on purpose: the row carries `accessTokenEncrypted` and the
 *  plaintext `verifyToken`, and `select()` sent both to the browser. */
export type InstagramAccountPublic = Pick<
  InstagramAccount,
  "id" | "igUserId" | "igUsername" | "agentId" | "status" | "createdAt"
>

export async function listAccounts(workspaceId: string): Promise<InstagramAccountPublic[]> {
  return db
    .select({
      id: schema.instagramAccounts.id,
      igUserId: schema.instagramAccounts.igUserId,
      igUsername: schema.instagramAccounts.igUsername,
      agentId: schema.instagramAccounts.agentId,
      status: schema.instagramAccounts.status,
      createdAt: schema.instagramAccounts.createdAt,
    })
    .from(schema.instagramAccounts)
    .where(eq(schema.instagramAccounts.workspaceId, workspaceId))
}

/** Used by the webhook to resolve which workspace+agent an incoming DM belongs
 *  to. Meta routes by the recipient IG user id. */
export async function getAccountByIgUserId(igUserId: string): Promise<InstagramAccount | null> {
  const rows = await db
    .select()
    .from(schema.instagramAccounts)
    .where(
      and(
        eq(schema.instagramAccounts.igUserId, igUserId),
        eq(schema.instagramAccounts.status, "active"),
      ),
    )
    .limit(1)
  return rows[0] ?? null
}

export async function deleteAccount(workspaceId: string, accountId: string): Promise<void> {
  const [row] = await db
    .select()
    .from(schema.instagramAccounts)
    .where(
      and(
        eq(schema.instagramAccounts.id, accountId),
        eq(schema.instagramAccounts.workspaceId, workspaceId),
      ),
    )
    .limit(1)
  if (!row) return
  // Best-effort unsubscribe; ignore failures (token may already be revoked).
  const token = decryptSecret(row.accessTokenEncrypted)
  if (row.pageId) {
    await fetch(`${META_GRAPH}/${row.pageId}/subscribed_apps?access_token=${token}`, {
      method: "DELETE",
    }).catch(() => {})
  } else {
    await unsubscribeInstagramMessages(token)
  }
  await db
    .delete(schema.instagramAccounts)
    .where(
      and(
        eq(schema.instagramAccounts.id, accountId),
        eq(schema.instagramAccounts.workspaceId, workspaceId),
      ),
    )
}

/**
 * `user_id` из signed_request Meta — это app-scoped id входа через Instagram
 * (он же приходит при обмене кода), а не профессиональный id аккаунта.
 * Сверяем с обоими: у старых строк и входа через Facebook app-scoped id нет.
 */
const byMetaUserId = (userId: string) =>
  or(
    eq(schema.instagramAccounts.igAppUserId, userId),
    eq(schema.instagramAccounts.igUserId, userId),
  )

/**
 * Пользователь отозвал доступ приложению в Instagram (Meta прислала
 * deauthorize): токен уже мёртв, слать «отписку» некуда. Помечаем все его
 * подключения `reauth` — кабинет покажет «войдите заново», а вебхуки и
 * воркер продления такие аккаунты пропускают. Возвращает число строк.
 */
export async function revokeAccountsByIgUserId(igUserId: string): Promise<number> {
  const rows = await db
    .update(schema.instagramAccounts)
    .set({ status: "reauth", updatedAt: new Date() })
    .where(byMetaUserId(igUserId))
    .returning({ id: schema.instagramAccounts.id })
  return rows.length
}

/**
 * Запрос Meta на удаление данных пользователя: стираем подключения этого
 * Instagram-аккаунта во всех воркспейсах вместе с токенами. Переписка с
 * покупателями остаётся у владельца бизнеса — это его данные, а не данные
 * аккаунта, который отозвал доступ.
 */
export async function purgeAccountsByIgUserId(igUserId: string): Promise<number> {
  const rows = await db
    .delete(schema.instagramAccounts)
    .where(byMetaUserId(igUserId))
    .returning({ id: schema.instagramAccounts.id })
  return rows.length
}
