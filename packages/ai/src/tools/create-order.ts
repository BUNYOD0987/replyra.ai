import { db, schema } from "@replyra/db"
import { tool } from "ai"
import { and, eq, gt } from "drizzle-orm"
import { z } from "zod"

/**
 * Заказ из чата: агент уточняет недостающее и сохраняет заказ отдельной
 * записью для владельца — карточкой в кабинете, с уведомлением.
 *
 * Клиент пишет «хочу два платья, доставка на Чиланзар» — раньше это оставалось
 * строкой в переписке, и владелец должен был выудить её из диалога сам.
 */
export const ORDER_RULE =
  "TAKING AN ORDER: the createOrder tool saves the customer's order (or a booking / sign-up request) for the manager of this business. " +
  "Call it when the customer clearly wants to buy, order or book something and you know what exactly and how many. " +
  "Before calling, ask for whatever is missing, one short question at a time: what and how many, a phone number, and a delivery address if they want delivery. " +
  "Do not call it for a question about price, availability or delivery terms — only for a real order. " +
  "Call it once per order, then tell the customer what it returned. " +
  "Never state a total price or a delivery date unless they are in the knowledge you were given, and never say an order is placed unless you called createOrder in this turn."

export type OrderDraft = {
  workspaceId: string
  conversationId: string
  channel: string | null
  items: string
  phone: string | null
  customerName: string | null
  address: string | null
  comment: string | null
}

/** Тот же заказ в том же диалоге за это время — повтор, а не новый заказ. */
const DUPLICATE_WINDOW_MS = 10 * 60_000

/**
 * Сохранить заказ. Повтор — тот же текст заказа в том же диалоге за последние
 * десять минут — не создаёт вторую запись: при сбое BullMQ пересоздаёт ответ
 * целиком, и модель вызывает инструмент ещё раз с теми же словами. Владельцу
 * два одинаковых заказа от одного клиента — это лишний звонок и неловкость.
 */
export async function saveOrder(draft: OrderDraft): Promise<{ id: string; duplicate: boolean }> {
  const since = new Date(Date.now() - DUPLICATE_WINDOW_MS)
  const [same] = await db
    .select({ id: schema.orders.id })
    .from(schema.orders)
    .where(
      and(
        eq(schema.orders.workspaceId, draft.workspaceId),
        eq(schema.orders.conversationId, draft.conversationId),
        eq(schema.orders.items, draft.items),
        gt(schema.orders.createdAt, since),
      ),
    )
    .limit(1)
  if (same) return { id: same.id, duplicate: true }

  const [row] = await db.insert(schema.orders).values(draft).returning({ id: schema.orders.id })
  return { id: row.id, duplicate: false }
}

const clean = (v: string | undefined): string | null => {
  const t = v?.trim()
  return t ? t : null
}

/**
 * Инструмент агента. Воркспейс, диалог и канал задаёт код, который строит
 * агента, — у модели таких полей нет, и подложить чужой воркспейс она не может.
 */
export const createOrder = (
  ctx: { workspaceId: string; conversationId: string; channel?: string },
  deps: { save: typeof saveOrder } = { save: saveOrder },
) =>
  tool({
    description:
      "Save the customer's order or booking request for the manager of this business. Use only when the customer clearly wants to buy, order or book, and you know what and how many.",
    inputSchema: z.object({
      items: z
        .string()
        .min(2)
        .max(1000)
        .describe("What the customer orders and how many, in the customer's own words"),
      phone: z.string().max(40).optional().describe("Customer's phone number, if given"),
      customerName: z.string().max(120).optional().describe("Customer's name, if given"),
      address: z.string().max(400).optional().describe("Delivery address, if delivery is wanted"),
      comment: z
        .string()
        .max(600)
        .optional()
        .describe("Anything else the manager must know: time, size, colour, payment"),
    }),
    execute: async (input) => {
      const { id, duplicate } = await deps.save({
        workspaceId: ctx.workspaceId,
        conversationId: ctx.conversationId,
        channel: ctx.channel ?? null,
        items: input.items.trim(),
        phone: clean(input.phone),
        customerName: clean(input.customerName),
        address: clean(input.address),
        comment: clean(input.comment),
      })
      return {
        created: true,
        orderId: id,
        tellCustomer: duplicate
          ? "This order is already saved — do not create it again. Tell the customer briefly, in their language, that the manager already has it and will confirm."
          : "The order is saved and passed to the manager, who will contact the customer to confirm it. Say so briefly in the customer's language. Do not promise a time or a total price.",
      }
    },
  })
