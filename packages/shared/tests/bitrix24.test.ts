import { expect, test } from "bun:test"
import { leadIdFromAddResult, parseLeads } from "../src/bitrix24"

test("reads the leads Bitrix24 actually returns (result is the array itself)", () => {
  // The shape below is exactly what crm.lead.list answers, after b24Call has
  // unwrapped `result`. The old code looked for a `.fetch` key that does not
  // exist, so `rows` was undefined and `.slice` threw — the API turned that
  // into a 502 and every connected portal's CRM board rendered empty.
  const leads = parseLeads([
    {
      ID: "17",
      TITLE: "Заявка из Telegram",
      NAME: "Акмал",
      PHONE: [{ VALUE: "+998901234567", VALUE_TYPE: "MOBILE" }],
      STATUS_ID: "IN_PROCESS",
      SOURCE_ID: "WEB",
    },
  ])

  expect(leads).toHaveLength(1)
  expect(leads[0]).toMatchObject({
    id: "17",
    title: "Заявка из Telegram",
    name: "Акмал",
    phone: "+998901234567",
    statusId: "IN_PROCESS",
  })
})

test("an empty portal yields an empty list, not a throw", () => {
  expect(parseLeads([])).toEqual([])
})

test("an unexpected body yields an empty list rather than crashing the page", () => {
  expect(parseLeads({ unexpected: true })).toEqual([])
  expect(parseLeads(null)).toEqual([])
  expect(parseLeads(undefined)).toEqual([])
})

test("a lead with no phone and no status still parses", () => {
  const [lead] = parseLeads([{ ID: "3", TITLE: "Без телефона" }])
  expect(lead?.phone).toBeNull()
  expect(lead?.statusId).toBe("NEW")
})

test("respects the limit", () => {
  const many = Array.from({ length: 5 }, (_, i) => ({ ID: String(i), TITLE: `L${i}` }))
  expect(parseLeads(many, 2)).toHaveLength(2)
})

test("crm.lead.add: the id IS the result, not result.id", () => {
  // The real portal answers {"result": 3, ...} and b24Call unwraps `result`,
  // so the argument here is the bare number. The old code read `.id` off it
  // and threw "returned no id" on every real Bitrix24 — invisible until a live
  // test against an actual portal.
  expect(leadIdFromAddResult(3)).toBe("3")
  expect(leadIdFromAddResult("42")).toBe("42")
  // Tolerate a wrapped variant without breaking, and never crash on junk.
  expect(leadIdFromAddResult({ id: 7 })).toBe("7")
  expect(leadIdFromAddResult(null)).toBe("")
  expect(leadIdFromAddResult(undefined)).toBe("")
})
