import { Elysia } from "elysia"
import { auth } from "../../lib/auth"
import { createLoginThrottle } from "../../lib/login-throttle"

/**
 * Запирание перебора ПО АККАУНТУ поверх лимита better-auth.
 *
 * Тот считает по IP, а IP берётся из заголовка, который на прямом обращении к
 * боевому хосту клиент подставляет сам: меняя его на каждом запросе, пароль
 * конкретного владельца перебирался без ограничений (проверено на живом
 * сервере). Здесь корзина привязана к адресу из тела запроса — сменить его,
 * не сменив цель, нельзя.
 */
const loginThrottle = createLoginThrottle()

/**
 * Auth plugin: mounts better-auth handler AND exposes an `auth: true` macro
 * that guards protected routes by resolving the session and injecting
 * `{ user, session }` into the handler context.
 *
 * Usage on a route: `{ auth: true }` → if no session, returns 401; otherwise
 * `user` and `session` are available in the handler.
 */
export const authPlugin = new Elysia({ name: "auth" })
  .onRequest(async ({ request, set }) => {
    if (request.method !== "POST" || !new URL(request.url).pathname.endsWith("/sign-in/email")) {
      return
    }
    // Тело нужно прочитать, не «съев» его для better-auth: клонируем.
    let email = ""
    try {
      const body = (await request.clone().json()) as { email?: unknown }
      email = typeof body.email === "string" ? body.email : ""
    } catch {
      return // не наш формат — пусть разбирается better-auth
    }
    if (!email) return

    const wait = loginThrottle.retryAfter(email)
    if (wait > 0) {
      set.status = 429
      set.headers["retry-after"] = String(wait)
      return { error: "too_many_attempts", retryAfterSeconds: wait }
    }
  })
  .onAfterHandle(async ({ request, response }) => {
    if (request.method !== "POST" || !new URL(request.url).pathname.endsWith("/sign-in/email")) {
      return
    }
    let email = ""
    try {
      const body = (await request.clone().json()) as { email?: unknown }
      email = typeof body.email === "string" ? body.email : ""
    } catch {
      return
    }
    if (!email) return
    // Считаем только НЕУДАЧИ: владелец, который вошёл, счётчик обнуляет.
    const ok = response instanceof Response ? response.status < 400 : true
    if (ok) loginThrottle.succeed(email)
    else loginThrottle.fail(email)
  })
  .mount(auth.handler)
  .macro({
    auth: {
      async resolve({ status, request: { headers } }) {
        const session = await auth.api.getSession({ headers })
        if (!session) {
          return status(401, { error: "unauthorized" })
        }
        return {
          user: session.user,
          session: session.session,
        }
      },
    },
  })
