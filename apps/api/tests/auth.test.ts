import {
  API_URL,
  afterAll,
  beforeAll,
  cleanupByEmail,
  cookieValue,
  expect,
  register,
  test,
  testEmail,
} from "./helpers"

let email: string
let sessionCookie: string

beforeAll(async () => {
  email = testEmail()
  const { cookie } = await register(email)
  sessionCookie = cookieValue(cookie)
})

afterAll(async () => {
  await cleanupByEmail(email)
})

test("register → creates user, returns session cookie", async () => {
  // registration happened in beforeAll; here we just assert the captured cookie
  expect(sessionCookie).toContain("replyra.session_token")
})

test("session → /api/auth/get-session returns the user", async () => {
  const res = await fetch(`${API_URL}/api/auth/get-session`, {
    headers: { cookie: sessionCookie },
  })
  const data = await res.json()
  expect(res.status).toBe(200)
  expect(data?.user?.email).toBe(email)
})

test("sign-in → with correct password succeeds", async () => {
  const res = await fetch(`${API_URL}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: "Test1234!" }),
  })
  expect(res.status).toBe(200)
  expect(res.headers.get("set-cookie")).toContain("replyra.session_token")
})

test("sign-in → session cookie is accepted by browsers (SameSite=None requires Secure)", async () => {
  const res = await fetch(`${API_URL}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: "Test1234!" }),
  })
  const setCookie = res.headers.get("set-cookie") ?? ""
  const sessionCookie = setCookie
    .split(/,(?=[^;]+=)/)
    .find((c) => c.includes("replyra.session_token"))
  expect(sessionCookie).toBeDefined()
  // Chrome/Firefox/Safari silently reject cookies with SameSite=None but no
  // Secure flag. Locally (http) the cookie must therefore use SameSite=Lax;
  // in production (https, cross-origin) SameSite=None + Secure is required.
  const attrs = (sessionCookie ?? "").toLowerCase()
  if (attrs.includes("samesite=none")) {
    expect(attrs).toContain("secure")
  }
})

test("sign-in → with wrong password fails (401)", async () => {
  const res = await fetch(`${API_URL}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: "WrongPassword!" }),
  })
  expect(res.status).toBe(401)
})

/**
 * Запирание по аккаунту работает через ЖИВОЙ маршрут, а не только в юните.
 *
 * Счётчик неудач читает тело запроса уже после ответа better-auth
 * (onAfterHandle в modules/auth/plugin.ts). Любая обёртка вокруг auth.handler,
 * которая заберёт тело себе, молча отключит запирание: вход будет работать, а
 * перебор перестанет считаться. Юнит-тест createLoginThrottle этого не увидит.
 */
test("sign-in → после 10 неудач аккаунт заперт (429), даже для верного пароля", async () => {
  const target = testEmail() // несуществующий: чужие тесты не запираем
  const attempt = () =>
    fetch(`${API_URL}/api/auth/sign-in/email`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: target, password: "WrongPassword!" }),
    })
  for (let i = 0; i < 10; i++) {
    expect((await attempt()).status).toBe(401)
  }
  const locked = await attempt()
  expect(locked.status).toBe(429)
  expect(((await locked.json()) as { error?: string }).error).toBe("too_many_attempts")
})

test("auto-provision: workspace created on signup", async () => {
  const { db, schema } = await import("@replyra/db")
  const { eq } = await import("drizzle-orm")
  const users = await db.select().from(schema.user).where(eq(schema.user.email, email))
  const ws = await db
    .select()
    .from(schema.workspaces)
    .where(eq(schema.workspaces.ownerId, users[0].id))
  expect(ws.length).toBe(1)
  // Имя воркспейса — имя человека, без «'s workspace»: в русском и узбекском
  // интерфейсе выходило «QA Владелец's workspace».
  expect(ws[0].name).toBe(users[0].name)
})

/**
 * Доверенные origin better-auth — это и цели редиректа после сброса пароля.
 * В списке стоял незарегистрированный replyra.ai: API отвечал 302 на любой
 * путь этого домена, и покупатель домена получил бы редирект со служебного
 * адреса API на свою страницу. Токен заведомо битый — ответ решает проверка
 * callbackURL, она идёт раньше проверки токена.
 */
test("reset-password: callbackURL на чужой домен → 403, на свой сайт → 302", async () => {
  const probe = (callbackURL: string) =>
    fetch(
      `${API_URL}/api/auth/reset-password/qa-probe-token?callbackURL=${encodeURIComponent(callbackURL)}`,
      { redirect: "manual" },
    )
  for (const foreign of [
    "https://replyra.ai/phish",
    "https://www.replyra.ai/phish",
    "https://evil.example/x",
  ]) {
    expect((await probe(foreign)).status).toBe(403)
  }
  const web = process.env.WEB_URL ?? "http://localhost:3000"
  const own = await probe(`${web}/ru/reset-password`)
  expect(own.status).toBe(302)
  expect(own.headers.get("location") ?? "").toStartWith(`${web}/ru/reset-password`)
})
