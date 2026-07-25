import { db, schema } from "@replyra/db"
import { asc, eq } from "drizzle-orm"

/**
 * Рабочее пространство владельца. Всегда САМОЕ РАННЕЕ, а не «какое вернёт БД».
 *
 * Предположение «у пользователя ровно один воркспейс» нарушает сам проект:
 * scripts/seed-demo.ts заводит второй, «Replyra Demo», на того же владельца.
 * Без ORDER BY порядок строк решает планировщик, и после сида кабинет мог
 * молча переключиться на демо-воркспейс: свои агенты, диалоги и база знаний
 * пропадали из интерфейса, а действия уходили в чужие данные.
 */
export async function getUserWorkspace(userId: string) {
  const rows = await db
    .select()
    .from(schema.workspaces)
    .where(eq(schema.workspaces.ownerId, userId))
    .orderBy(asc(schema.workspaces.createdAt))
    .limit(1)
  return rows[0] ?? null
}

/** Resolve workspace for a user, throwing if none exists. */
export async function requireUserWorkspace(userId: string) {
  const ws = await getUserWorkspace(userId)
  if (!ws) {
    throw new WorkspaceError("NO_WORKSPACE", "User has no workspace")
  }
  return ws
}

export class WorkspaceError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message)
    this.name = "WorkspaceError"
  }
}
