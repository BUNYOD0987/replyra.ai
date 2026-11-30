import { describe, expect, test } from "bun:test"
import { agentInstructions, orderCreatedIn } from "../src/agents"
import { buildTools } from "../src/tools"
import { ORDER_RULE, type OrderDraft, createOrder } from "../src/tools/create-order"

/**
 * Заказ из чата.
 *
 * Клиент пишет «хочу два платья, доставка на Чиланзар» — агент уточняет
 * недостающее и сохраняет заказ отдельной записью для владельца. Раньше это
 * оставалось строкой в переписке.
 */
const ctx = { workspaceId: "ws1", conversationId: "c1", channel: "telegram" }

function toolWith(saved: OrderDraft[], id = "order-1") {
  return createOrder(ctx, {
    save: async (draft) => {
      saved.push(draft)
      return { id, duplicate: false }
    },
  })
}

// biome-ignore lint/suspicious/noExplicitAny: вызов execute инструмента напрямую, мимо модели
const run = (tool: any, input: Record<string, unknown>) => tool.execute(input, {} as never)

describe("createOrder", () => {
  test("инструмент есть только у агента, который знает свой диалог", () => {
    expect(Object.keys(buildTools({ workspaceId: "ws", ragEnabled: false }))).toEqual([])
    expect(
      Object.keys(
        buildTools({ workspaceId: "ws", ragEnabled: false, conversationId: "c1" }),
      ).sort(),
    ).toEqual(["createOrder", "requestHuman", "tagConversation"])
  })

  test("сохраняет заказ в своём воркспейсе и диалоге — их задаёт код, а не модель", async () => {
    const saved: OrderDraft[] = []
    const out = await run(toolWith(saved), {
      items: "  2 платья икат, размер M  ",
      phone: " +998 90 123 45 67 ",
      customerName: "Aziza",
      address: "Чиланзар, 12",
      comment: "после 18:00",
      // Модель не может подложить чужой воркспейс: таких полей у инструмента нет.
      workspaceId: "чужой",
    })

    expect(saved).toEqual([
      {
        workspaceId: "ws1",
        conversationId: "c1",
        channel: "telegram",
        items: "2 платья икат, размер M",
        phone: "+998 90 123 45 67",
        customerName: "Aziza",
        address: "Чиланзар, 12",
        comment: "после 18:00",
      },
    ])
    expect(out.created).toBe(true)
    expect(out.orderId).toBe("order-1")
    expect(out.tellCustomer).toContain("manager")
  })

  test("необязательные поля не превращаются в пустые строки", async () => {
    const saved: OrderDraft[] = []
    await run(toolWith(saved), { items: "1 шарф", phone: "", address: "   " })
    expect(saved[0]).toEqual({
      workspaceId: "ws1",
      conversationId: "c1",
      channel: "telegram",
      items: "1 шарф",
      phone: null,
      customerName: null,
      address: null,
      comment: null,
    })
  })

  test("повторный вызов с тем же заказом клиенту не обещает второй заказ", async () => {
    const tool = createOrder(ctx, { save: async () => ({ id: "order-1", duplicate: true }) })
    const out = await run(tool, { items: "1 шарф" })
    expect(out.created).toBe(true)
    expect(out.orderId).toBe("order-1")
    expect(out.tellCustomer).toContain("already")
  })
})

describe("правило приёма заказов", () => {
  test("добавляется только вместе с инструментом", () => {
    const withTool = agentInstructions(
      { systemPrompt: "Ты продавец." },
      { canHandOff: true, canTakeOrders: true },
    )
    const without = agentInstructions(
      { systemPrompt: "Ты продавец." },
      { canHandOff: true, canTakeOrders: false },
    )
    expect(withTool).toContain(ORDER_RULE)
    expect(without).not.toContain("createOrder")
  })

  test("велит сначала уточнить недостающее и не считать сумму самому", () => {
    expect(ORDER_RULE).toMatch(/phone/i)
    expect(ORDER_RULE).toMatch(/how many/i)
    expect(ORDER_RULE).toMatch(/total/i)
  })
})

describe("orderCreatedIn", () => {
  const step = (toolName: string, output: unknown) => ({ toolResults: [{ toolName, output }] })

  test("находит заказ, созданный в этом ходе", () => {
    expect(orderCreatedIn([step("createOrder", { created: true, orderId: "o7" })])).toBe("o7")
  })

  test("без вызова инструмента заказа нет", () => {
    expect(orderCreatedIn([])).toBeNull()
    expect(orderCreatedIn([step("requestHuman", { handedOver: true })])).toBeNull()
    expect(orderCreatedIn([step("createOrder", { created: false })])).toBeNull()
  })
})
