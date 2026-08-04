import { db, schema } from "@replyra/db"
import { and, eq, isNotNull } from "drizzle-orm"

/**
 * Заморожен ли воркспейс баном владельца.
 *
 * Отдельно от квоты, хотя вызывается рядом: у квоты есть свой вежливый ответ
 * покупателю («лимит исчерпан, ответит менеджер»), а при бане покупатель
 * должен видеть молчание — решение владельца платформы не выносится наружу.
 *
 * Кеша нет намеренно: бан обязан срабатывать мгновенно, ради этого он и нужен.
 *
 * Близнец живёт в apps/api/src/services/workspace-ban.ts — так же, как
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
