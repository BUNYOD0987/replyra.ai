import { db, schema } from "@replyra/db"
import { betterAuth } from "better-auth"
import { drizzleAdapter } from "better-auth/adapters/drizzle"
import { APIError, createAuthMiddleware } from "better-auth/api"
import { getBan } from "../services/ban"
import { notifyStaff, signupNotice } from "../services/sales"
import {
  INVITE_HEADER,
  consumeInvite,
  isInviteValid,
  signupsClosed,
} from "../services/signup-invites"
import { FORWARDED_CLIENT_IP_HEADER } from "./client-ip"

if (!process.env.BETTER_AUTH_SECRET) {
  throw new Error("BETTER_AUTH_SECRET is not set")
}

export const auth = betterAuth({
  database: drizzleAdapter(db, {
    provider: "pg",
  }),
  secret: process.env.BETTER_AUTH_SECRET,
  baseURL: process.env.API_URL ?? "http://localhost:3002",
  // localhost is a DEV-only trusted origin. Trusting it in production means
  // any page served from a developer's machine — a stray dev server, a
  // malicious package that listens on :3000 — can drive credentialed requests
  // against the live API and read the answers. It buys nothing in production.
  //
  // Только адреса, которые реально принадлежат владельцу. Здесь стояли
  // https://replyra.ai и https://www.replyra.ai — но домен не куплен (30.09:
  // NXDOMAIN, whois «Domain not found»). Доверенный origin better-auth — это и
  // проверка Origin, и разрешённая цель callbackURL: API отвечал 302 на
  // /reset-password/…?callbackURL=https://replyra.ai/…, то есть любой, кто
  // купит домен, получал редирект со служебного адреса API на свою страницу.
  // Купят домен — вернуть вместе с переездом WEB_URL, не раньше.
  trustedOrigins: [
    process.env.WEB_URL ?? "http://localhost:3000",
    ...(process.env.NODE_ENV === "production" ? [] : ["http://localhost:3000"]),
    "https://replyra-app.vercel.app",
  ],
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 100,
    // SIGNUPS_CLOSED=1 — новые аккаунты только по приглашению (27.09 владелец
    // закрыл регистрацию, 19.11 появились одноразовые приглашения). Проверка —
    // в hooks.before ниже, на сервере: /sign-up/email зовут и мимо сайта.
    // Открыть для всех — убрать переменную.
    disableSignUp: false,
  },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/sign-up/email" || !signupsClosed()) return
      const code = ctx.headers?.get(INVITE_HEADER)
      if (await isInviteValid(code, (ctx.body as { email?: unknown } | undefined)?.email)) return
      // Тот же код, что отдавал better-auth при disableSignUp: сайт его знает.
      throw new APIError("BAD_REQUEST", {
        code: "EMAIL_PASSWORD_SIGN_UP_DISABLED",
        message: "Email and password sign up is not enabled",
      })
    }),
  },
  advanced: {
    // Лимит считается по IP, и IP здесь — только уже проверенный: заголовок
    // выставляет withResolvedClientIp (lib/request-limit.ts) в обёртке вокруг
    // auth.handler, перезаписывая всё, что прислал клиент. Сам better-auth
    // проверить общий секрет не умеет, поэтому список из одного заголовка.
    //
    // Раньше первым шёл x-vercel-forwarded-for: браузер ходит к API напрямую,
    // мимо Vercel, серверные запросы сайта его сами не ставили — надёжного
    // источника не осталось, а подделать мог любой и обходить лимит на вход и
    // регистрацию. А серверный /get-session всех посетителей делил один адрес
    // Vercel и одну корзину.
    ipAddress: {
      ipAddressHeaders: [FORWARDED_CLIENT_IP_HEADER],
    },
    cookiePrefix: "replyra",
    // Cookie topology, controlled by COOKIE_DOMAIN:
    //
    // COOKIE_DOMAIN=".replyra.flexart.app" (production): web on
    // replyra.flexart.app and API on api.replyra.flexart.app are same-site, so
    // the session cookie is scoped to the shared parent domain and shipped
    // with SameSite=Lax. This is the only topology where Vercel's SSR sees the
    // session (a cookie set by the API's own host never reaches the web
    // server) and where Safari/iOS — which block third-party cookies
    // outright — can log in.
    //
    // COOKIE_DOMAIN unset + production used to fall back to SameSite=None,
    // which was the only cross-site option — and also removed the entire CSRF
    // defence, because there is no CSRF token anywhere in these routes. One
    // deleted env var and every mutating endpoint became one-click forgeable
    // from any origin. The branch is gone: production without COOKIE_DOMAIN
    // now fails to log in (loudly, and only for the operator's own setup)
    // instead of silently shipping an insecure cookie.
    //
    // Locally (http) browsers reject SameSite=None without Secure entirely,
    // and Secure cookies never survive http — so use Lax: web (:3000) and
    // api (:3011) are both localhost, which browsers treat as same-site.
    defaultCookieAttributes: process.env.COOKIE_DOMAIN
      ? { sameSite: "lax", secure: true, httpOnly: true }
      : { sameSite: "lax", secure: process.env.NODE_ENV === "production", httpOnly: true },
    crossSubDomainCookies: process.env.COOKIE_DOMAIN
      ? { enabled: true, domain: process.env.COOKIE_DOMAIN }
      : { enabled: false },
  },
  session: {
    expiresIn: 60 * 60 * 24 * Number(process.env.SESSION_MAX_AGE_DAYS ?? 30),
    updateAge: 60 * 60 * 24, // refresh session once per day
  },
  rateLimit: {
    // Per-IP rate limiting on auth endpoints to slow brute-force attempts.
    window: 60, // seconds
    max: 20, // requests per window globally
    rules: {
      "/sign-in/email": { window: 60, max: 5 },
      "/sign-up/email": { window: 60, max: 5 },
    },
  },
  databaseHooks: {
    user: {
      create: {
        after: async (user, ctx) => {
          // Регистрация по приглашению — гасим код, второй раз он не пустит.
          const invite = ctx?.headers?.get(INVITE_HEADER)
          if (invite) await consumeInvite(invite, user.id).catch(() => {})
          // Auto-provision a personal workspace + owner membership for each new user.
          // Mirrors the legacy register-route transaction (user → workspace → member).
          const [workspace] = await db
            .insert(schema.workspaces)
            .values({
              // Просто имя человека. «QA Владелец's workspace» — английский
              // притяжательный в русском и узбекском интерфейсе, а языка
              // интерфейса в этом хуке нет, так что нейтральное имя без
              // склеек. Пустое имя (вход без него) — часть email до «@».
              name: user.name.trim() || user.email.split("@")[0],
              ownerId: user.id,
              plan: "free",
            })
            .returning()
          await db.insert(schema.workspaceMembers).values({
            workspaceId: workspace.id,
            userId: user.id,
            role: "owner",
          })
          // Владелец платформы узнаёт о регистрации сразу: первая живая
          // пролежала незамеченной шесть дней. Не ждём — медленный Telegram
          // не должен тормозить регистрацию; сбой отправки её тоже не ломает.
          void notifyStaff(signupNotice(user.name, user.email))
        },
      },
    },
    /**
     * Гейт бана. Стоит на СОЗДАНИИ СЕССИИ, а не на входе по email, и это
     * принципиально: хук срабатывает уже после проверки пароля. Посторонний,
     * знающий чужой email, получит обычное «неверный email или пароль» и не
     * узнает ни о бане, ни о причине. Причину видит только тот, кто ввёл
     * верный пароль, то есть сам владелец.
     */
    session: {
      create: {
        before: async (session) => {
          const ban = await getBan(session.userId)
          if (ban) {
            throw new APIError("FORBIDDEN", {
              code: "USER_BANNED",
              message: ban.reason,
            })
          }
          // Ничего не возвращаем: хук ожидает void | boolean | { data }, и
          // возврат самой сессии типами не проходит. Пропускаем как есть.
        },
      },
    },
  },
})

export type Auth = typeof auth
