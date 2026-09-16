import { expect, mock, test } from "bun:test"

// «Цены» в windows-1251 — так отдают старые узбекские и русские сайты.
const cp1251Page = (contentType: string, head = "") =>
  Object.assign(
    new Uint8Array([
      ...new TextEncoder().encode(`<html><head>${head}</head><body><p>`),
      0xd6,
      0xe5,
      0xed,
      0xfb,
      ...new TextEncoder().encode("</p></body></html>"),
    ]),
    { contentType },
  )

let page = cp1251Page("")
const shared = await import("@replyra/shared")
mock.module("@replyra/shared", () => ({ ...shared, safeFetch: async () => page }))
const { extractSourceText } = await import("../src/services/ingest")

test("windows-1251 из заголовка ответа читается по-русски", async () => {
  page = cp1251Page("text/html; charset=windows-1251")
  expect(await extractSourceText("url", { url: "https://old.uz/" })).toContain("Цены")
})

test("windows-1251 из <meta> страницы читается по-русски", async () => {
  page = cp1251Page("text/html", '<meta charset="windows-1251">')
  expect(await extractSourceText("url", { url: "https://old.uz/" })).toContain("Цены")
})
