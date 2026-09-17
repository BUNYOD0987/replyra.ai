/**
 * Имя и @ник собеседника в директе. Вебхук Instagram присылает только
 * IG-scoped id — без этого в «Диалогах» и карточке лида вместо человека
 * стояла бы строка цифр. Профиль отдаёт User Profile API тому бизнесу,
 * которому человек написал сам.
 */
import { db, schema } from "@replyra/db"
import { decryptSecret } from "@replyra/shared"
import { eq } from "drizzle-orm"

const IG_GRAPH = "https://graph.instagram.com/v25.0"
const FB_GRAPH = "https://graph.facebook.com/v21.0"
const TIMEOUT_MS = 5_000

type Conversation = { id: string; contactName: string | null; contactUsername?: string | null }

/**
 * Дописать имя и ник в диалог, если их ещё нет. Любой сбой — диалог как был:
 * ответ клиенту важнее подписи в кабинете.
 */
export async function fillInstagramContact<C extends Conversation>(
  conv: C,
  accountId: string,
  senderId: string,
): Promise<C> {
  if (conv.contactName) return conv
  try {
    const [acc] = await db
      .select({
        token: schema.instagramAccounts.accessTokenEncrypted,
        pageId: schema.instagramAccounts.pageId,
      })
      .from(schema.instagramAccounts)
      .where(eq(schema.instagramAccounts.id, accountId))
      .limit(1)
    if (!acc) return conv
    const token = decryptSecret(acc.token)
    const id = encodeURIComponent(senderId)
    // Вход через Instagram — токен пользователя в заголовке на graph.instagram.com;
    // вход через Facebook — Page-токен в параметре на graph.facebook.com.
    const res = acc.pageId
      ? await fetch(
          `${FB_GRAPH}/${id}?fields=name,username&access_token=${encodeURIComponent(token)}`,
          {
            signal: AbortSignal.timeout(TIMEOUT_MS),
          },
        )
      : await fetch(`${IG_GRAPH}/${id}?fields=name,username`, {
          headers: { Authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(TIMEOUT_MS),
        })
    if (!res.ok) return conv
    const profile = (await res.json()) as { name?: string; username?: string }
    const username = profile.username?.trim() || null
    const contactName = profile.name?.trim() || (username ? `@${username}` : null)
    if (!contactName) return conv

    await db
      .update(schema.conversations)
      .set({ contactName, contactUsername: username })
      .where(eq(schema.conversations.id, conv.id))
    return { ...conv, contactName, contactUsername: username }
  } catch {
    return conv
  }
}
