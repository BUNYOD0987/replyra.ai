import { describe, expect, test } from "bun:test"
import { SESSION_COOKIE_NAMES, findSessionCookie } from "./session-cookie"

/** Мини-хранилище с формой ответа next/headers и middleware. */
const store = (jar: Record<string, string>) => (name: string) =>
  jar[name] !== undefined ? { name, value: jar[name] } : undefined

describe("findSessionCookie", () => {
  test("находит куку с префиксом __Secure- (домен, https-baseURL)", () => {
    const found = findSessionCookie(store({ "__Secure-replyra.session_token": "abc" }))
    expect(found).toEqual({ name: "__Secure-replyra.session_token", value: "abc" })
  })

  test("находит куку без префикса (локальная разработка по http)", () => {
    const found = findSessionCookie(store({ "replyra.session_token": "abc" }))
    expect(found).toEqual({ name: "replyra.session_token", value: "abc" })
  })

  test("понимает дефолтный префикс better-auth", () => {
    const found = findSessionCookie(store({ "better-auth.session_token": "abc" }))
    expect(found?.value).toBe("abc")
  })

  test("пустое значение — это не сессия", () => {
    expect(findSessionCookie(store({ "replyra.session_token": "" }))).toBeUndefined()
  })

  test("без куки — undefined, а не падение", () => {
    expect(findSessionCookie(store({}))).toBeUndefined()
  })

  test("защищённый вариант выигрывает у незащищённого, если есть оба", () => {
    // Так бывает ровно один переход: старая кука ещё не истекла, новая уже
    // поставлена. Брать надо ту, что соответствует текущей схеме.
    const found = findSessionCookie(
      store({ "replyra.session_token": "старая", "__Secure-replyra.session_token": "новая" }),
    )
    expect(found?.value).toBe("новая")
  })

  test("список имён не пуст и начинается с защищённого", () => {
    expect(SESSION_COOKIE_NAMES[0]).toBe("__Secure-replyra.session_token")
  })
})
