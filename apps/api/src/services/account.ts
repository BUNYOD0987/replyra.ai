import { db, schema } from "@replyra/db"
import { and, eq, inArray, ne, or } from "drizzle-orm"
import { deleteBot, listBots } from "./telegram"
import { deleteAccount as deleteTelegramAccount } from "./telegram-account"

/**
 * Удаление аккаунта владельцем — то, что обещано на странице /data-deletion и
 * что спрашивает ревью Meta.
 *
 * Порядок важен: сначала отключаем каналы у внешних сервисов, потом стираем
 * пользователя. Удалить строку первым проще, но тогда Telegram навсегда
 * останется с вебхуком на наш адрес, а ключи от чужого аккаунта — живыми у
 * нас в момент падения. Всё, что лежит в нашей базе (воркспейсы, агенты, база
 * знаний, диалоги, токены, обращения в поддержку, роль admin), уносит каскад
 * внешнего ключа на user.
 *
 * Исключение — записи о продажах: платежи и включённые заявки на тариф
 * переживают удаление обезличенными (set null), как обещает /data-deletion —
 * сведения об оплатах хранятся по закону о бухгалтерском учёте.
 */
export async function deleteUserAccount(userId: string): Promise<void> {
  const workspaces = await db
    .select({ id: schema.workspaces.id })
    .from(schema.workspaces)
    .where(eq(schema.workspaces.ownerId, userId))

  for (const ws of workspaces) {
    // Боты: снимаем вебхук у Telegram, иначе он продолжит слать апдейты в
    // никуда. Обе функции best-effort и не бросают наружу.
    const bots = await listBots(ws.id).catch(() => [])
    for (const bot of bots) {
      await deleteBot(ws.id, bot.id).catch((e) =>
        console.error(`[account] failed to detach bot ${bot.id}:`, e),
      )
    }

    // Личные Telegram-аккаунты: выходим из сессии MTProto, чтобы ключи от
    // чужого номера не остались действительными на стороне Telegram.
    const accounts = await db
      .select({ id: schema.telegramAccounts.id })
      .from(schema.telegramAccounts)
      .where(eq(schema.telegramAccounts.workspaceId, ws.id))
    for (const acc of accounts) {
      await deleteTelegramAccount(ws.id, acc.id).catch((e) =>
        console.error(`[account] failed to log out telegram account ${acc.id}:`, e),
      )
    }
  }

  // Невключённые заявки (ждут или отменены) — не продажа, а данные аккаунта:
  // их стираем. Включённые остаются, но без следов человека: чат с ботом и
  // диалог убираем здесь, аккаунт и воркспейс обнулит set null.
  const ownRequests =
    workspaces.length > 0
      ? or(
          eq(schema.planRequests.userId, userId),
          inArray(
            schema.planRequests.workspaceId,
            workspaces.map((w) => w.id),
          ),
        )
      : eq(schema.planRequests.userId, userId)
  await db
    .delete(schema.planRequests)
    .where(and(ownRequests, ne(schema.planRequests.status, "done")))
  await db
    .update(schema.planRequests)
    .set({ customerChatId: null, customerLang: null, conversationId: null })
    .where(ownRequests)

  await db.delete(schema.user).where(eq(schema.user.id, userId))
}
