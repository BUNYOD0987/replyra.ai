import { describe, expect, test } from "bun:test"
import { legacyRedirectTarget } from "./legacy-host"

const at = (host: string, path: string) =>
  legacyRedirectTarget(host, new URL(`https://${host}${path}`))

describe("legacyRedirectTarget", () => {
  test("старый прод-адрес уводит на домен, сохраняя путь", () => {
    expect(at("replyra-app.vercel.app", "/ru/blog/skolko-stoit-chat-bot")).toBe(
      "https://replyra.flexart.app/ru/blog/skolko-stoit-chat-bot",
    )
  })

  test("параметры запроса сохраняются — по ним считают переходы из рассылок", () => {
    expect(at("replyra-app.vercel.app", "/ru?utm_source=telegram")).toBe(
      "https://replyra.flexart.app/ru?utm_source=telegram",
    )
  })

  test("рабочий домен не трогаем", () => {
    expect(at("replyra.flexart.app", "/ru")).toBeNull()
  })

  test("превью-деплой не трогаем — там свой адрес по замыслу", () => {
    expect(at("replyra-4uu0gccxl-flex27853-3462s-projects.vercel.app", "/ru")).toBeNull()
  })

  test("регистр хоста не имеет значения", () => {
    expect(at("Replyra-App.Vercel.App", "/uz")).toBe("https://replyra.flexart.app/uz")
  })

  test("без заголовка Host ничего не делаем", () => {
    expect(legacyRedirectTarget(null, new URL("https://replyra-app.vercel.app/ru"))).toBeNull()
  })
})
