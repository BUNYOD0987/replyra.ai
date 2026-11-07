import { beforeAll, expect, test } from "bun:test"
import {
  InstagramLoginError,
  buildInstagramLoginUrl,
  connectWithInstagramCode,
  igLoginEnabled,
  subscribeInstagramMessages,
} from "../src/services/instagram-login"

/**
 * Вход через Instagram без Facebook-страницы.
 *
 * Сеть подменена: проверяем, что уходит в Meta и что берём из ответов. Главная
 * ловушка — идентификатор: обмен кода отдаёт app-scoped id, а вебхуки и Send API
 * адресуют аккаунт профессиональным id из /me. Возьми не тот — и входящие
 * сообщения не найдут аккаунт, бот молчит без единой ошибки.
 */

beforeAll(() => {
  process.env.INSTAGRAM_APP_ID = "1303000384972405"
  process.env.INSTAGRAM_APP_SECRET = "ig-secret-test"
})

type Call = { url: string; init?: RequestInit }

function fakeFetch(responses: Record<string, unknown>, calls: Call[]): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    calls.push({ url, init })
    const key = Object.keys(responses).find((k) => url.startsWith(k))
    return new Response(JSON.stringify(key ? responses[key] : { error: { code: 1 } }), {
      status: key ? 200 : 400,
    })
  }) as typeof fetch
}

test("включается только с ключами Instagram-приложения", () => {
  expect(igLoginEnabled()).toBe(true)
})

test("адрес входа: Instagram, два разрешения, state", () => {
  const u = new URL(buildInstagramLoginUrl("https://api.example/instagram/oauth/callback", "st1"))
  expect(u.origin + u.pathname).toBe("https://www.instagram.com/oauth/authorize")
  expect(u.searchParams.get("client_id")).toBe("1303000384972405")
  expect(u.searchParams.get("response_type")).toBe("code")
  expect(u.searchParams.get("scope")).toBe(
    "instagram_business_basic,instagram_business_manage_messages,instagram_business_manage_comments",
  )
  expect(u.searchParams.get("state")).toBe("st1")
})

test("код → долгий токен → профессиональный id из /me, а не app-scoped", async () => {
  const calls: Call[] = []
  const f = fakeFetch(
    {
      "https://api.instagram.com/oauth/access_token": {
        access_token: "short",
        user_id: 111, // app-scoped — НЕ тот id
      },
      "https://graph.instagram.com/access_token": { access_token: "long", expires_in: 5184000 },
      "https://graph.instagram.com/v25.0/me": {
        user_id: "17841400000000001",
        username: "dilnoza.style",
      },
    },
    calls,
  )
  const before = Date.now()
  const r = await connectWithInstagramCode("AQCode123#_", "https://api.example/cb", f)
  expect(r.igUserId).toBe("17841400000000001")
  // App-scoped id — отдельно: под ним придут deauthorize и удаление данных.
  expect(r.igAppUserId).toBe("111")
  expect(r.igUsername).toBe("dilnoza.style")
  expect(r.accessToken).toBe("long")
  expect(r.expiresAt.getTime()).toBeGreaterThanOrEqual(before + 59 * 24 * 3600 * 1000)

  // «#_» в конце кода — не часть кода.
  const body = new URLSearchParams(String(calls[0].init?.body))
  expect(body.get("code")).toBe("AQCode123")
  expect(body.get("grant_type")).toBe("authorization_code")
  expect(body.get("client_secret")).toBe("ig-secret-test")
  expect(calls[1].url).toContain("grant_type=ig_exchange_token")
  expect((calls[2].init?.headers as Record<string, string>).authorization).toBe("Bearer long")
})

test("личный аккаунт (нет user_id) — понятная причина, а не «oauth_failed»", async () => {
  const f = fakeFetch(
    {
      "https://api.instagram.com/oauth/access_token": { access_token: "short" },
      "https://graph.instagram.com/access_token": { access_token: "long", expires_in: 100 },
      "https://graph.instagram.com/v25.0/me": {},
    },
    [],
  )
  await expect(connectWithInstagramCode("c", "https://x/cb", f)).rejects.toMatchObject({
    code: "no_instagram_business_account",
  })
})

test("код не обменялся — token_exchange_failed", async () => {
  const f = fakeFetch({}, [])
  const err = await connectWithInstagramCode("c", "https://x/cb", f).catch((e) => e)
  expect(err).toBeInstanceOf(InstagramLoginError)
  expect(err.code).toBe("token_exchange_failed")
})

test("подписка на сообщения: только messages, токен в заголовке", async () => {
  const calls: Call[] = []
  await subscribeInstagramMessages(
    "long",
    fakeFetch({ "https://graph.instagram.com/v25.0/me/subscribed_apps": { success: true } }, calls),
  )
  expect(calls[0].url).toContain("subscribed_fields=messages,comments")
  expect(calls[0].init?.method).toBe("POST")
  await expect(subscribeInstagramMessages("long", fakeFetch({}, []))).rejects.toMatchObject({
    code: "subscribe_failed",
  })
})
