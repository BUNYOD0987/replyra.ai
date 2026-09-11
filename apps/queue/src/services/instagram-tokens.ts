import { db, schema } from "@replyra/db"
import { decryptSecret, encryptSecret } from "@replyra/shared"
import { and, eq, isNull, lt } from "drizzle-orm"

/**
 * Продление токенов входа через Instagram.
 *
 * Токен живёт ~60 дней. Не продлить вовремя — и бот клиента молча перестаёт
 * отвечать в директ, а владелец узнаёт об этом от своих покупателей. Продлевать
 * можно токен старше суток и ещё живой; раз в сутки берём те, у кого до конца
 * меньше 20 дней, — запас на несколько неудачных попыток.
 *
 * У аккаунтов, подключённых через Facebook (есть page_id), Page-токен не
 * истекает — их не трогаем.
 */
const REFRESH_URL = "https://graph.instagram.com/refresh_access_token"
const WINDOW_MS = 20 * 24 * 3600 * 1000

type Fetch = typeof fetch

export async function refreshInstagramTokens(
  now = new Date(),
  f: Fetch = fetch,
): Promise<{ refreshed: number; failed: number }> {
  const due = await db
    .select({
      id: schema.instagramAccounts.id,
      token: schema.instagramAccounts.accessTokenEncrypted,
    })
    .from(schema.instagramAccounts)
    .where(
      and(
        isNull(schema.instagramAccounts.pageId),
        eq(schema.instagramAccounts.status, "active"),
        lt(schema.instagramAccounts.tokenExpiresAt, new Date(now.getTime() + WINDOW_MS)),
      ),
    )

  let refreshed = 0
  let failed = 0
  for (const acc of due) {
    const res = await f(
      `${REFRESH_URL}?${new URLSearchParams({
        grant_type: "ig_refresh_token",
        access_token: decryptSecret(acc.token),
      })}`,
    )
      .then(async (r) => ({ status: r.status, body: (await r.json()) as RefreshBody }))
      .catch(() => ({ status: 0, body: {} as RefreshBody }))

    if (res.body.access_token) {
      await db
        .update(schema.instagramAccounts)
        .set({
          accessTokenEncrypted: encryptSecret(res.body.access_token),
          tokenExpiresAt: new Date(now.getTime() + (res.body.expires_in ?? 60 * 24 * 3600) * 1000),
          updatedAt: now,
        })
        .where(eq(schema.instagramAccounts.id, acc.id))
      refreshed++
      continue
    }
    failed++
    // Токен отозван или истёк (OAuthException, код 190) — продлить уже нельзя,
    // нужен повторный вход. Помечаем, чтобы кабинет попросил переподключить.
    // Сетевой сбой (status 0, 5xx) не трогаем — повторим завтра.
    if (res.body.error?.code === 190) {
      await db
        .update(schema.instagramAccounts)
        .set({ status: "reauth", updatedAt: now })
        .where(eq(schema.instagramAccounts.id, acc.id))
    }
    console.error(
      `[queue] токен Instagram ${acc.id} не продлён:`,
      res.status,
      res.body.error?.message ?? "",
    )
  }
  return { refreshed, failed }
}

type RefreshBody = {
  access_token?: string
  expires_in?: number
  error?: { code?: number; message?: string }
}
