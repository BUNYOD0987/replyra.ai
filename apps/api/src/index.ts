import { cors } from "@elysiajs/cors"
import { openapi } from "@elysiajs/openapi"
import { db } from "@replyra/db"
import { closeQueues } from "@replyra/queues"
import * as Sentry from "@sentry/bun"
import { sql } from "drizzle-orm"
import { Elysia } from "elysia"
import { isDeveloper } from "./lib/admin"
import { shouldExposeApiDocs } from "./lib/api-docs"
import { auth } from "./lib/auth"
import { isExemptFromRequestLimit, withinRequestLimits } from "./lib/request-limit"
import { accountModule } from "./modules/account"
import { adminBoard } from "./modules/admin"
import { adminDataModule } from "./modules/admin-data"
import { adminsModule } from "./modules/admins"
import { agentsModule } from "./modules/agents"
import { amocrmModule } from "./modules/amocrm"
import { attentionModule } from "./modules/attention"
import { authPlugin } from "./modules/auth/plugin"
import { billingModule } from "./modules/billing"
import { clickModule } from "./modules/billing/click"
import { paymeModule } from "./modules/billing/payme"
import { polarModule } from "./modules/billing/polar"
import { billzModule } from "./modules/billz"
import { bitrix24Module } from "./modules/bitrix24"
import { broadcastModule } from "./modules/broadcast"
import { chatModule } from "./modules/chat"
import { conversationsModule } from "./modules/conversations"
import { demoModule } from "./modules/demo"
import { developerApiModule, developerKeysModule } from "./modules/developer"
import { instagramModule } from "./modules/instagram"
import { knowledgeModule } from "./modules/knowledge"
import { mcpModule } from "./modules/mcp"
import { metricsModule } from "./modules/metrics"
import { miniAppLinkModule, miniAppModule } from "./modules/miniapp"
import { moyskladModule } from "./modules/moysklad"
import { onecModule } from "./modules/onec"
import { ordersModule } from "./modules/orders"
import { remindersModule } from "./modules/reminders"
import { replyTemplatesModule } from "./modules/reply-templates"
import { searchModule } from "./modules/search"
import { statusModule } from "./modules/status"
import { stockModule } from "./modules/stock"
import { studioModule } from "./modules/studio"
import { supportModule } from "./modules/support"
import { telegramModule } from "./modules/telegram"
import { voiceModule } from "./modules/voice"
import { whatsappModule } from "./modules/whatsapp"
import { widgetAdminModule, widgetModule } from "./modules/widget"
import { workflowsModule } from "./modules/workflows"
import { MAX_UPLOAD_BYTES } from "./services/knowledge"
import { recordPlatformError } from "./services/ops"
import { WorkspaceError } from "./services/workspace"

const WEB_URL = process.env.WEB_URL ?? "http://localhost:3000"
const PORT = Number(process.env.PORT ?? 3002)
/** Сайты, которым API отвечает с куками: только наш кабинет. */
const SITE_ORIGINS = [
  WEB_URL,
  ...(process.env.NODE_ENV === "production" ? [] : ["http://localhost:3000"]),
]
/**
 * Потолок тела запроса. У Bun по умолчанию 128 МБ — столько читалось в память
 * на любом публичном маршруте. Самое крупное легальное тело — файл базы знаний
 * (MAX_UPLOAD_BYTES) в multipart; запас на обёртку формы.
 */
const MAX_REQUEST_BODY_BYTES = MAX_UPLOAD_BYTES + 1024 * 1024

// Error monitoring. Without SENTRY_DSN this never initializes and every
// capture below is a no-op — dev and CI run clean without an account.
if (process.env.SENTRY_DSN) {
  Sentry.init({ dsn: process.env.SENTRY_DSN, environment: process.env.NODE_ENV })
}

const app = new Elysia()
  /**
   * Потолок запросов на адрес — САМЫМ ПЕРВЫМ, до CORS, разбора тела и всего
   * остального: смысл в том, чтобы флуд стоил нам одной команды в Redis, а не
   * похода в базу. Точечные лимиты (вход, демо, виджет) стоят уже после
   * разбора запроса и от прикладного флуда по произвольным маршрутам не
   * спасают. Подробности и почему это не защита от объёмной атаки — в
   * lib/request-limit.ts.
   */
  .onRequest(({ request, set }) => {
    const path = new URL(request.url).pathname
    if (isExemptFromRequestLimit(path)) return
    // Два потолка: на ЗАЯВЛЕННЫЙ адрес (точность для обычного пользователя) и
    // на РЕАЛЬНОГО собеседника (заявленный адрес подделывается заголовком).
    // Порядок и исключение для своего сайта — в lib/request-limit.ts.
    return withinRequestLimits(request).then((ok) => {
      if (ok) return
      set.status = 429
      return new Response(JSON.stringify({ error: "too_many_requests" }), {
        status: 429,
        headers: { "content-type": "application/json", "retry-after": "60" },
      })
    })
  })
  // Куки — только нашему кабинету. Плагин ставит allow-credentials на КАЖДЫЙ
  // ответ, а origin отражает и для виджета на чужом сайте, и «*» для запросов
  // без Origin: выходило «*» + credentials на /health и чужой отражённый
  // origin + credentials на /widget/*. Куки туда не ходят (решает
  // originAllowed виджета), но и разрешать там нечего. Хук стоит ДО плагина:
  // на preflight плагин отвечает сам, и после него хук бы не выполнился.
  .onRequest(({ request, set }) => {
    const origin = request.headers.get("origin")
    if (!origin || !SITE_ORIGINS.includes(origin)) {
      // biome-ignore lint/performance/noDelete: присвоение undefined ушло бы в ответ строкой «undefined»
      delete set.headers["access-control-allow-credentials"]
    }
  })
  .use(
    cors({
      // Same reasoning as trustedOrigins in lib/auth.ts: a credentialed CORS
      // allowance for localhost is a free hole in production with no upside.
      //
      // Виджет — исключение, и без него канал «чат на сайте» не работает
      // вообще. Он живёт на ЧУЖОМ сайте, то есть его origin заведомо не наш;
      // браузер перед POST шлёт preflight, глобальный плагин отвечал на него
      // раньше модуля и без Access-Control-Allow-Origin — запрос блокировался
      // ещё до отправки. Через curl это незаметно: он не делает preflight.
      // Публичные маршруты /widget/* пропускаем на уровне CORS, а решение
      // «этому сайту можно» принимает сам модуль по allowedOrigins виджета
      // (widget/index.ts: originAllowed → 403).
      origin: (request) => {
        const path = new URL(request.url).pathname
        if (path.startsWith("/widget/")) return true
        const origin = request.headers.get("origin")
        if (!origin) return true
        return SITE_ORIGINS.includes(origin)
      },
      credentials: true,
      // Плагин по умолчанию разрешает браузеру помнить ответ на preflight
      // 5 секунд. Кабинет и виджет живут на другом origin, поэтому почти
      // каждое сохранение, ответ оператора и сообщение в чат шли двумя
      // запросами вместо одного: сначала OPTIONS, потом сам запрос — лишний
      // круг до сервера (из Ташкента ~0,1–0,25 с). Правила CORS меняются
      // только с выкаткой, так что помнить можно долго; Chrome всё равно
      // держит не дольше двух часов.
      maxAge: 7200,
      // По умолчанию плагин перечислял в expose-headers имена заголовков
      // ЗАПРОСА — за Caddy это host, via, x-forwarded-for…: схема прокси
      // наружу, а пользы ноль. content-type/content-length браузер отдаёт и
      // без списка; из своих заголовков кабинету может пригодиться только
      // retry-after (его ставят лимиты входа).
      exposeHeaders: ["retry-after"],
      // X-Init-Data — Telegram Mini App (modules/miniapp): подписанные данные
      // вэб-вью едут заголовком на каждый запрос.
      allowedHeaders: ["Content-Type", "Authorization", "X-Signup-Invite", "X-Init-Data"],
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    }),
  )
  // Документация API — только вне прода. До этого /openapi и /openapi/json
  // отдавались всем: 36 КБ спеки со списком каждого маршрута, включая
  // /admin/*, /billing/* и CRM. Пустой Elysia вместо ветвления снаружи —
  // чтобы не рвать цепочку .use(): на ней держится вывод типов для Eden.
  .use(
    shouldExposeApiDocs(process.env.NODE_ENV)
      ? openapi({
          documentation: {
            info: { title: "Replyra API", version: "0.1.0" },
          },
        })
      : new Elysia({ name: "openapi-disabled" }),
  )
  // Обработчик ошибок объявлен ДО маршрутов и плагинов, и это обязательно.
  // Elysia отдаёт обработчик только тому, что зарегистрировано после него, а
  // плагин Bull Board ставит собственный onError и перехватывал разбор ошибок
  // у всего приложения. Пока этот блок стоял в конце цепочки, он не выполнялся
  // НИ РАЗУ: любое исключение уходило клиенту дефолтным ответом Elysia — с
  // текстом внутренней ошибки наружу, без строки в логе и без события в Sentry
  // (проверено запросом к заведомо падающему маршруту).
  .onError(({ code, error, set, request }) => {
    // NO_WORKSPACE — ожидаемый ответ (403), а не сбой. Логировать его стеком
    // до разбора кода значило печатать «ошибку» на каждый заход пользователя
    // без воркспейса и слать то же самое в Sentry. Сначала разбираем
    // ожидаемое, шумим только на действительно неожиданном.
    // Сравниваем КОД, а не текст: WorkspaceError бросается с code
    // "NO_WORKSPACE", а message у неё — «User has no workspace». Ветка не
    // срабатывала никогда, и пользователь без воркспейса получал 500 вместо
    // осмысленного 403, по которому кабинет умеет отправить его на вход.
    if (error instanceof WorkspaceError && error.code === "NO_WORKSPACE") {
      set.status = 403
      return { error: "no_workspace" }
    }
    // Ожидаемые исходы, у которых Elysia уже формирует правильный ответ:
    // 422 с разбором невалидных полей, 404, 400 на битом теле. Возврат
    // undefined отдаёт их дефолтной обработке. Без этой ветки обработчик
    // подменял их на 500 — клиент переставал понимать, что именно не так,
    // а лог заполняли чужие сканеры, стучащиеся в несуществующие пути.
    //
    // Кроме VALIDATION: дефолтный ответ Elysia кладёт в found присланное тело
    // целиком — 2 МБ на входе давали 2 МБ ответа (в dev вдвое больше, с
    // errors). Эхо бесплатно умножало трафик и работу сервера на любом
    // публичном POST. Отвечаем тем же 422, но только где и что не так.
    if (code === "VALIDATION") {
      set.status = 422
      return {
        error: "validation",
        on: error.type,
        property: error.valueError?.path || undefined,
        message: error.valueError?.message,
      }
    }
    if (code === "NOT_FOUND" || code === "PARSE" || code === "INVALID_COOKIE_SIGNATURE") {
      return
    }
    console.error(`[api] ${code}:`, error)
    Sentry.captureException(error)
    // Та же ошибка — в Developer-консоль: админ видит сбои без доступа к Sentry.
    recordPlatformError({
      source: "api",
      route: `${request.method} ${new URL(request.url).pathname}`,
      error,
    })
    set.status = 500
    return { error: "internal" }
  })
  /**
   * Health check that can actually fail.
   *
   * This used to return `{status:"ok"}` unconditionally while being the
   * platform's healthCheckPath — so with Postgres unreachable the API kept
   * passing health checks, kept receiving traffic, and 500'd every request.
   * A liveness probe that cannot report illness is worse than none: it
   * suppresses the restart that would have fixed it.
   */
  .get(
    "/health",
    async ({ set }) => {
      try {
        await db.execute(sql`select 1`)
      } catch {
        set.status = 503
        return { status: "degraded", db: "unreachable", ts: Date.now() }
      }
      return { status: "ok", db: "ok", ts: Date.now() }
    },
    { detail: { summary: "Health check", tags: ["system"] } },
  )
  // Global guard for the Bull Board dashboard: gate the /admin/queues prefix by
  // ADMIN_EMAILS. onRequest runs before routing, so it covers Bull Board's own
  // scoped routes reliably.
  .onRequest(async ({ request, set }) => {
    const { pathname } = new URL(request.url)
    if (!pathname.startsWith("/admin/queues")) return
    if (request.method === "OPTIONS") return // let CORS handle preflight
    const session = await auth.api.getSession({ headers: request.headers })
    if (!session) {
      set.status = 401
      return { error: "unauthorized" }
    }
    if (!isDeveloper(session.user)) {
      set.status = 403
      return { error: "forbidden" }
    }
  })
  .use(authPlugin)
  .use(agentsModule)
  .use(metricsModule)
  .use(workflowsModule)
  .use(chatModule)
  .use(conversationsModule)
  .use(demoModule)
  .use(telegramModule)
  .use(instagramModule)
  .use(whatsappModule)
  .use(bitrix24Module)
  .use(amocrmModule)
  .use(knowledgeModule)
  .use(ordersModule)
  .use(billzModule)
  .use(moyskladModule)
  .use(onecModule)
  .use(stockModule)
  .use(statusModule)
  .use(replyTemplatesModule)
  .use(attentionModule)
  .use(searchModule)
  .use(billingModule)
  .use(paymeModule)
  .use(clickModule)
  .use(polarModule)
  .use(developerApiModule)
  .use(developerKeysModule)
  .use(mcpModule)
  .use(miniAppModule)
  .use(miniAppLinkModule)
  .use(broadcastModule)
  .use(remindersModule)
  .use(voiceModule)
  .use(studioModule)
  .use(widgetModule)
  .use(widgetAdminModule)
  .use(adminDataModule)
  .use(adminsModule)
  .use(supportModule)
  .use(accountModule)
  .use(adminBoard)
  .listen({ port: PORT, maxRequestBodySize: MAX_REQUEST_BODY_BYTES })

export type App = typeof app

/**
 * Graceful shutdown. Without this the API was SIGTERM'd and SIGKILL'd 30s
 * later on every deploy, dropping in-flight payment webhooks, Telegram
 * enqueues and streaming chat responses mid-sentence. The queue worker already
 * drained properly; the API did not stop at all.
 */
let shuttingDown = false
async function shutdown() {
  if (shuttingDown) return
  shuttingDown = true
  console.log("[api] shutting down — draining in-flight requests…")
  await app.stop().catch(() => {})
  await closeQueues().catch(() => {})
  process.exit(0)
}
process.on("SIGTERM", shutdown)
process.on("SIGINT", shutdown)

console.log(`🚀 Replyra API on http://localhost:${app.server?.port}`)
if (shouldExposeApiDocs(process.env.NODE_ENV))
  console.log(`   OpenAPI: http://localhost:${app.server?.port}/openapi`)
console.log(`   CORS:    ${WEB_URL}`)
