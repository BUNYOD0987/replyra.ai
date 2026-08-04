import { describe, expect, test } from "bun:test"
import { buildCsp, makeNonce } from "./csp"

const NONCE = "test-nonce"

function directive(csp: string, name: string): string {
  const found = csp.split("; ").find((d) => d.startsWith(`${name} `))
  if (!found) throw new Error(`нет директивы ${name} в: ${csp}`)
  return found
}

describe("connect-src", () => {
  test("API на нашем origin — хватает 'self'", () => {
    const csp = buildCsp({ nonce: NONCE, dev: false, apiUrl: undefined })
    expect(directive(csp, "connect-src")).toBe("connect-src 'self'")
  })

  test("API на своём домене попадает в список источников", () => {
    // Ровно тот случай, ради которого это и сделано: домен куплен, прокси
    // /backend выключился, браузер ходит на api.replyra.ai напрямую.
    const csp = buildCsp({
      nonce: NONCE,
      dev: false,
      apiUrl: "https://api.replyra.ai",
    })
    expect(directive(csp, "connect-src")).toContain("https://api.replyra.ai")
  })

  test("из URL берётся только origin, без пути", () => {
    const csp = buildCsp({
      nonce: NONCE,
      dev: false,
      apiUrl: "https://replyra-app.vercel.app/backend",
    })
    expect(directive(csp, "connect-src")).toBe("connect-src 'self' https://replyra-app.vercel.app")
  })

  test("мусор вместо URL не роняет сборку политики", () => {
    const csp = buildCsp({ nonce: NONCE, dev: false, apiUrl: "не-адрес" })
    expect(directive(csp, "connect-src")).toBe("connect-src 'self'")
  })
})

describe("script-src", () => {
  test("nonce и strict-dynamic на месте", () => {
    const csp = buildCsp({ nonce: NONCE, dev: false })
    expect(directive(csp, "script-src")).toContain(`'nonce-${NONCE}'`)
    expect(directive(csp, "script-src")).toContain("'strict-dynamic'")
  })

  test("в проде нет unsafe-eval", () => {
    const csp = buildCsp({ nonce: NONCE, dev: false })
    expect(csp).not.toContain("unsafe-eval")
  })

  test("в деве unsafe-eval есть — без него не работает HMR", () => {
    const csp = buildCsp({ nonce: NONCE, dev: true })
    expect(directive(csp, "script-src")).toContain("'unsafe-eval'")
  })
})

describe("прочие директивы", () => {
  test("фрейминг и base-uri закрыты", () => {
    const csp = buildCsp({ nonce: NONCE, dev: false })
    expect(directive(csp, "frame-ancestors")).toBe("frame-ancestors 'none'")
    expect(directive(csp, "base-uri")).toBe("base-uri 'self'")
    expect(directive(csp, "object-src")).toBe("object-src 'none'")
  })
})

describe("nonce", () => {
  test("каждый вызов даёт новое значение", () => {
    expect(makeNonce()).not.toBe(makeNonce())
  })

  test("это base64 достаточной длины", () => {
    expect(makeNonce()).toMatch(/^[A-Za-z0-9+/]{20,}={0,2}$/)
  })
})
