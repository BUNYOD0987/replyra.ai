import type { BillzProduct } from "@replyra/shared"
import { tool } from "ai"
import { z } from "zod"

/**
 * Склад в разговоре: агент спрашивает складскую систему магазина и называет
 * цену и остаток товара на эту минуту.
 *
 * База знаний — это прайс на момент загрузки; складская система знает, что
 * последнюю пару продали час назад. Инструмент выдаётся только воркспейсу, у
 * которого склад подключён.
 */
export const STOCK_RULE =
  "CHECKING STOCK: the checkStock tool looks a product up in the shop's own inventory system and returns its current price and how many are in stock, per shop. " +
  "Call it whenever the customer asks whether a specific product is available, how many are left, or what it costs — pass the product name, article or barcode as the query (a few words, nothing else). " +
  "For price and availability of a specific product, its result is live and wins over the knowledge excerpts. " +
  "State prices and quantities exactly as returned; if the quantity is 0, say it is out of stock. " +
  "A null quantity means availability is not known to the system — that is NOT zero: do not say such a product is in stock and do not say it is out of stock, say you will check availability with a colleague. A null price likewise is not known: do not quote one. " +
  "Never state stock or a price for a specific product from memory, and never invent one when the tool finds nothing."

/**
 * Ответ складской системы. `ok: false` — она не ответила или отказала; `code`
 * — почему (unavailable, rate_limited, invalid_key…): агенту он не нужен, а
 * в журнале проверок по нему видно, что именно сломалось.
 */
export type StockAnswer = { ok: true; products: BillzProduct[] } | { ok: false; code?: string }

/** Поиск товара в складской системе воркспейса — собирается в stock.ts. */
export type StockLookup = (query: string) => Promise<StockAnswer>

const UNAVAILABLE = {
  found: false,
  unavailable: true,
  tellCustomer:
    "The shop's inventory system did not answer. Do not guess the price or stock: say you need to check with a colleague and offer to pass the question to a manager.",
} as const

/** Указание лежит рядом с товаром: по одному null слабая модель говорила «есть в наличии». */
const STOCK_UNKNOWN =
  "Availability of this product is not known to the inventory system. Do not say it is in stock and do not say it is out of stock: state the price if there is one and say you will check availability with a colleague."

/**
 * Общий остаток по магазинам. Если склад не сообщил остаток ни по одному
 * (у базы 1С может не быть регистра остатков) — это «неизвестно», а не ноль:
 * иначе агент ответил бы «нет в наличии» про товар, который лежит на полке.
 */
export function totalStock(p: BillzProduct): number | null {
  const known = p.shops.flatMap((s) => (s.stock === null ? [] : [s.stock]))
  return known.length > 0 ? known.reduce((sum, n) => sum + n, 0) : null
}

export const checkStock = (lookup: StockLookup) =>
  tool({
    description:
      "Look a product up in the shop's inventory system: current price and quantity in stock per shop. Use for questions about availability, remaining quantity or price of a specific product.",
    inputSchema: z.object({
      query: z
        .string()
        .min(2)
        .max(100)
        .describe(
          "Product name, article (SKU) or barcode — a few words, without the question itself",
        ),
    }),
    execute: async ({ query }) => {
      // Сбой склада не должен стоить клиенту ответа: агент скажет, что уточнит.
      const res = await lookup(query.trim()).catch((): StockAnswer => ({ ok: false }))
      if (!res.ok) return UNAVAILABLE
      if (res.products.length === 0) {
        return {
          found: false,
          tellCustomer:
            "The product was not found in the shop's inventory system. Say it was not found under that name and offer to check with a manager — do not invent a price or availability.",
        }
      }
      return {
        found: true,
        products: res.products.map((p) => ({
          name: p.name,
          sku: p.sku,
          unit: p.unit,
          totalInStock: totalStock(p),
          ...(totalStock(p) === null ? { tellCustomer: STOCK_UNKNOWN } : {}),
          shops: p.shops.map((s) => ({
            shop: s.shop,
            inStock: s.stock,
            price: s.price,
            promoPrice: s.promoPrice,
            currency: s.currency,
          })),
        })),
      }
    },
  })
