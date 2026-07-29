import { db, schema } from "@replyra/db"
import { eq } from "drizzle-orm"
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
 * знаний, диалоги, токены), уносит каскад внешнего ключа на user.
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

  await db.delete(schema.user).where(eq(schema.user.id, userId))
}
