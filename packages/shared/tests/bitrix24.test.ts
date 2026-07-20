import { afterEach, expect, test } from "bun:test"
import { listLeads } from "../src/bitrix24"

const WEBHOOK = "https://acme.bitrix24.ru/rest/1/CODE/"
const realFetch = globalThis.fetch

afterEach(() => {
  globalThis.fetch = realFetch
})

function respondWith(body: unknown) {
  globalThis.fetch = (async () =>
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    })) as typeof fetch
}

test("reads the leads Bitrix24 actually returns (result is the array itself)", async () => {
  // The shape below is exactly what crm.lead.list answers. The old code looked
  // for a `.fetch` key that does not exist, so `rows` was undefined and
  // `.slice` threw — the API turned that into a 502 and every connected
  // portal's CRM board rendered empty.
  respondWith({
    result: [
      {
        ID: "17",
        TITLE: "Заявка из Telegram",
        NAME: "Акмал",
        PHONE: [{ VALUE: "+998901234567", VALUE_TYPE: "MOBILE" }],
        STATUS_ID: "IN_PROCESS",
        SOURCE_ID: "WEB",
      },
    ],
    total: 1,
  })

  const leads = await listLeads(WEBHOOK)
  expect(leads).toHaveLength(1)
  expect(leads[0]).toMatchObject({
    id: "17",
    title: "Заявка из Telegram",
    name: "Акмал",
    phone: "+998901234567",
    statusId: "IN_PROCESS",
  })
})

test("an empty portal yields an empty list, not a throw", async () => {
  respondWith({ result: [], total: 0 })
  expect(await listLeads(WEBHOOK)).toEqual([])
})

test("an unexpected body yields an empty list rather than crashing the page", async () => {
  respondWith({ result: { unexpected: true } })
  expect(await listLeads(WEBHOOK)).toEqual([])
})

test("respects the limit", async () => {
  respondWith({
    result: Array.from({ length: 5 }, (_, i) => ({ ID: String(i), TITLE: `L${i}` })),
    total: 5,
  })
  expect(await listLeads(WEBHOOK, 2)).toHaveLength(2)
})
