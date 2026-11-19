import { Elysia, t } from "elysia"
import { auth } from "../../lib/auth"
import { withResolvedClientIp } from "../../lib/client-ip"
import { createLoginThrottle } from "../../lib/login-throttle"
import { inviteEmail, isInviteValid, signupsClosed } from "../../services/signup-invites"

/**
 * Запирание перебора ПО АККАУНТУ поверх лимита better-auth.
 *
 * Тот считает по IP. Адрес теперь проверенный (см. withResolvedClientIp ниже),
 * но и честный IP-лимит перебор не останавливает: у атакующего может быть много
 * адресов. А раньше заголовок с адресом клиент подставлял сам, меняя его на
 * каждом запросе, — и пароль конкретного владельца перебирался без ограничений
 * (проверено на живом сервере). Здесь корзина привязана к адресу из тела
 * запроса — сменить его, не сменив цель, нельзя.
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
  /**
   * Открыта ли регистрация — для сайта.
   *
   * SIGNUPS_CLOSED живёт только в окружении API, а сайт на Vercel о нём не
   * знал: все «Начать бесплатно» вели на обычную форму, и отказ человек видел
   * лишь после того, как заполнил её. Второй флаг в Vercel разъехался бы с
   * этим, поэтому сайт спрашивает здесь. Значение — из самого конфига
   * better-auth: ответ совпадает с тем, что /sign-up/email на деле пропустит.
   */
  .get("/auth/signup-status", () => ({
    open: !signupsClosed(),
  }))
  /**
   * Действует ли приглашение (/signup?invite=…): сайт показывает форму вместо
   * «регистрация закрыта». Email отдаём, только если приглашение на него —
   * чтобы подставить в форму; чужой код ничего не раскрывает.
   */
  .get(
    "/auth/invite/:code",
    async ({ params }) => {
      const valid = await isInviteValid(params.code, undefined).catch(() => false)
      if (valid) return { valid: true, email: null }
      const bound = await inviteEmail(params.code)
      return bound ? { valid: true, email: bound } : { valid: false, email: null }
    },
    { params: t.Object({ code: t.String({ maxLength: 64 }) }) },
  )
  // better-auth получает копию запроса с уже проверенным адресом клиента: сам
  // он общий секрет сервера сайта проверить не умеет (lib/client-ip.ts).
  .mount((request) => auth.handler(withResolvedClientIp(request)))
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
