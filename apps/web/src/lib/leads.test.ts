import { expect, test } from "bun:test"
import {
  LEAD_CHANNELS as API_CHANNELS,
  LEAD_PERIODS as API_PERIODS,
} from "../../../api/src/services/conversations"
import en from "../../messages/en.json"
import ru from "../../messages/ru.json"
import uz from "../../messages/uz.json"
import { LEAD_CHANNELS, LEAD_PERIODS, leadsHref, leadsLimit, parseLeadFilters } from "./leads"

test("источники и периоды в кабинете — те же, что понимает API", () => {
  expect([...LEAD_CHANNELS]).toEqual([...API_CHANNELS])
  expect([...LEAD_PERIODS]).toEqual([...API_PERIODS])
})

test("у каждого источника и периода есть подпись на трёх языках", () => {
  for (const m of [ru, uz, en]) {
    for (const c of LEAD_CHANNELS) expect(m.dashboard.channels[c].length).toBeGreaterThan(2)
    for (const d of LEAD_PERIODS) expect(m.crmB.leads[`d${d}`].length).toBeGreaterThan(2)
  }
})

test("фильтры из адреса: незнакомое отбрасывается, песочницу выбрать нельзя", () => {
  expect(parseLeadFilters({ source: "telegram", agent: "a1", days: "30" })).toEqual({
    channel: "telegram",
    agentId: "a1",
    days: "30",
  })
  expect(parseLeadFilters({ source: "web", agent: "x".repeat(65), days: "365" })).toEqual({
    channel: undefined,
    agentId: undefined,
    days: undefined,
  })
  expect(parseLeadFilters({})).toEqual({ channel: undefined, agentId: undefined, days: undefined })
})

test("«Показать ещё» добавляет по 50 строк и останавливается на 200", () => {
  expect(leadsLimit(undefined)).toBe(50)
  expect(leadsLimit("1")).toBe(100)
  expect(leadsLimit("3")).toBe(200)
  expect(leadsLimit("99")).toBe(200)
  expect(leadsLimit("-5")).toBe(50)
  expect(leadsLimit("abc")).toBe(50)
})

test("ссылка сохраняет фильтры и ведёт к списку", () => {
  expect(leadsHref({})).toBe("/app/crm#leads")
  expect(leadsHref({ channel: "telegram", days: "7" }, 2)).toBe(
    "/app/crm?source=telegram&days=7&more=2#leads",
  )
})
