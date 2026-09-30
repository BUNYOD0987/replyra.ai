import { expect, test } from "bun:test"
import { LOCALE_COOKIE } from "./routing"
import { localeCookieString } from "./switch-locale"

test("кука языка — годовая, на весь сайт, с тем же именем, что у middleware", () => {
  expect(localeCookieString("en")).toBe(
    `NEXT_LOCALE=en; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`,
  )
  expect(LOCALE_COOKIE.name).toBe("NEXT_LOCALE")
})
