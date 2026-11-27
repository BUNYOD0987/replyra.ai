import { db, schema } from "@replyra/db"
import type { Order, OrderStatus } from "@replyra/db/schema"
import { and, desc, eq } from "drizzle-orm"

/** Сколько заказов отдаём кабинету за раз — последние, новые сверху. */
const LIST_LIMIT = 200

/**
 * Заказы воркспейса. Создаёт их не кабинет, а агент в чате (инструмент
 * createOrder в @replyra/ai) — здесь владелец их читает и ведёт по статусам.
 */
export async function listOrders(workspaceId: string): Promise<Order[]> {
  return db
    .select()
    .from(schema.orders)
    .where(eq(schema.orders.workspaceId, workspaceId))
    .orderBy(desc(schema.orders.createdAt))
    .limit(LIST_LIMIT)
}

/**
 * Выгрузка для CSV: все заказы воркспейса (не 200, как в кабинете) —
 * но потолок 5000: выгрузка не должна становиться дампом базы.
 */
export async function listOrdersForExport(workspaceId: string): Promise<Order[]> {
  return db
    .select()
    .from(schema.orders)
    .where(eq(schema.orders.workspaceId, workspaceId))
    .orderBy(desc(schema.orders.createdAt))
    .limit(5000)
}

/**
 * Сменить статус. Воркспейс в условии — граница арендатора: чужой заказ не
 * меняется, вызывающий получает null и отвечает 404.
 */
export async function setOrderStatus(
  workspaceId: string,
  orderId: string,
  status: OrderStatus,
): Promise<Order | null> {
  const [row] = await db
    .update(schema.orders)
    .set({ status, updatedAt: new Date() })
    .where(and(eq(schema.orders.id, orderId), eq(schema.orders.workspaceId, workspaceId)))
    .returning()
  return row ?? null
}
