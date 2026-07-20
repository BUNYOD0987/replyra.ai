import { expect, test } from "bun:test"
import { AmoError, baseUrl, mainContactId, mergeLeadContacts, parseAccount } from "../src/amocrm"

test("accepts what a customer will actually paste", () => {
  // Three shapes, one account. Anything stricter turns a working token into a
  // support ticket.
  for (const input of [
    "mycompany",
    "MyCompany",
    "  mycompany  ",
    "mycompany.amocrm.ru",
    "https://mycompany.amocrm.ru",
    "https://mycompany.amocrm.ru/leads/pipeline/123",
  ]) {
    expect(parseAccount(input)).toEqual({ subdomain: "mycompany", domain: "amocrm.ru" })
  }
})

test("a pasted path is discarded, not treated as part of the host", () => {
  // The customer copies the URL from their browser, path and all. The path is
  // dropped because we build our own URL from the subdomain — there is nothing
  // for "../.." to traverse, since it never reaches a request.
  expect(parseAccount("mycompany/../..")).toEqual({
    subdomain: "mycompany",
    domain: "amocrm.ru",
  })
})

test("recognises Kommo, the same product internationally", () => {
  expect(parseAccount("https://shop.kommo.com/")).toEqual({
    subdomain: "shop",
    domain: "kommo.com",
  })
})

test("refuses anything that isn't a plain subdomain", () => {
  // This is the security boundary: the host is assembled by us from the
  // subdomain, so a subdomain carrying a dot, a slash, an @ or a colon is the
  // only way a customer could aim our servers somewhere else.
  for (const bad of [
    "evil.com",
    "sub.evil.com",
    "mycompany@evil.com",
    "mycompany:8080",
    "169.254.169.254",
    "-leading-dash",
    "",
    "a".repeat(70),
  ]) {
    expect(() => parseAccount(bad)).toThrow(AmoError)
  }
})

test("embedded contacts carry no name — it comes from the /contacts join", () => {
  // The shape below is exactly what `/leads?with=contacts` answers on a real
  // account: contacts as `{id, is_main}`, nothing else. The old code read
  // `contacts[0].name` and every lead on the board showed a blank contact.
  const leads = [
    {
      id: 43751209,
      name: "telegram — Проверка Replyra",
      price: null,
      status_id: 87322002,
      _embedded: { contacts: [{ id: 65180295, is_main: true }] },
    },
    { id: 1, name: "Без контакта", price: 500, status_id: 87322002 },
  ]
  const merged = mergeLeadContacts(leads, new Map([[65180295, "Проверка Replyra"]]))
  expect(merged[0].contactName).toBe("Проверка Replyra")
  expect(merged[0].statusId).toBe("87322002")
  expect(merged[1].contactName).toBeNull()
})

test("the main contact wins over the merely first", () => {
  const lead = {
    id: 2,
    name: "Два контакта",
    price: null,
    status_id: 1,
    _embedded: {
      contacts: [
        { id: 10, is_main: false },
        { id: 11, is_main: true },
      ],
    },
  }
  expect(mainContactId(lead)).toBe(11)
  // A name lookup that came back empty must read as "no name", not "".
  expect(mergeLeadContacts([lead], new Map([[11, ""]]))[0].contactName).toBeNull()
})

test("the assembled URL is always an amoCRM host", () => {
  const { subdomain, domain } = parseAccount("mycompany")
  expect(baseUrl(subdomain, domain)).toBe("https://mycompany.amocrm.ru/api/v4")
  // A URL parser must agree — no path or credential smuggled into the host.
  const u = new URL(baseUrl(subdomain, domain))
  expect(u.host).toBe("mycompany.amocrm.ru")
  expect(u.username).toBe("")
})
