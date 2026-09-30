import { describe, expect, test } from "bun:test"
import { legacyHostRedirects } from "./legacy-host"

const rules = legacyHostRedirects()

/** Совпадёт ли хост с условием `has` так же, как это делает Next (^…$). */
const matches = (host: string) =>
  rules.some((r) => r.has.some((h) => new RegExp(`^${h.value}$`).test(host.toLowerCase())))

describe("legacyHostRedirects", () => {
  test("старый прод-адрес уводит на домен постоянным редиректом, со всем путём", () => {
    expect(rules).toEqual([
      {
        source: "/:path*",
        has: [{ type: "host", value: "replyra-app\\.vercel\\.app" }],
        destination: "https://replyra.flexart.app/:path*",
        permanent: true,
      },
    ])
  })

  test("правило ловит старый хост в любом регистре — Next приводит его к нижнему", () => {
    expect(matches("replyra-app.vercel.app")).toBe(true)
    expect(matches("Replyra-App.Vercel.App")).toBe(true)
  })

  test("рабочий домен не трогаем", () => {
    expect(matches("replyra.flexart.app")).toBe(false)
  })

  test("превью-деплой не трогаем — там свой адрес по замыслу", () => {
    expect(matches("replyra-4uu0gccxl-flex27853-3462s-projects.vercel.app")).toBe(false)
  })

  test("точки в хосте — буквальные, а не «любой символ»", () => {
    expect(matches("replyra-appxvercel.app")).toBe(false)
  })
})
