import { db, schema } from "@replyra/db"
import { and, eq, isNotNull } from "drizzle-orm"

/**
 * Заморожен ли воркспейс баном владельца.
 *
 * Отдельно от квоты, хотя вызывается рядом с ней. У квоты есть свой вежливый
 * ответ покупателю («оставьте сообщение, ответит менеджер»), а при бане
 * покупатель должен видеть молчание: решение владельца платформы не выносится
 * наружу. Смешать две проверки — значит однажды отдать не тот текст.
 *
 * Кеша нет намеренно: бан обязан срабатывать мгновенно, ради этого он и нужен.
 * Соседняя проверка квоты на том же шаге всё равно ходит в базу.
 *
 * Близнец живёт в apps/queue/src/services/workspace-ban.ts — так же, как
 * дублируется quota.ts. Меняешь здесь — меняй там.
 */
export async function isOwnerBanned(workspaceId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: schema.workspaces.id })
    .from(schema.workspaces)
    .innerJoin(schema.user, eq(schema.workspaces.ownerId, schema.user.id))
    .where(and(eq(schema.workspaces.id, workspaceId), isNotNull(schema.user.bannedAt)))
    .limit(1)
  return Boolean(row)
}
