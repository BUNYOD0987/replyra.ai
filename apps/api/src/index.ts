import { cors } from "@elysiajs/cors"
import { openapi } from "@elysiajs/openapi"
import * as Sentry from "@sentry/bun"
import { Elysia } from "elysia"
import { isAdminEmail } from "./lib/admin"
import { auth } from "./lib/auth"
import { adminBoard } from "./modules/admin"
import { adminDataModule } from "./modules/admin-data"
import { agentsModule } from "./modules/agents"
import { authPlugin } from "./modules/auth/plugin"
import { billingModule } from "./modules/billing"
import { clickModule } from "./modules/billing/click"
import { paymeModule } from "./modules/billing/payme"
import { bitrix24Module } from "./modules/bitrix24"
import { chatModule } from "./modules/chat"
import { conversationsModule } from "./modules/conversations"
import { demoModule } from "./modules/demo"
import { instagramModule } from "./modules/instagram"
import { knowledgeModule } from "./modules/knowledge"
import { metricsModule } from "./modules/metrics"
import { telegramModule } from "./modules/telegram"
import { voiceModule } from "./modules/voice"
import { widgetAdminModule, widgetModule } from "./modules/widget"
import { whatsappModule } from "./modules/whatsapp"
import { workflowsModule } from "./modules/workflows"

const WEB_URL = process.env.WEB_URL ?? "http://localhost:3000"
const PORT = Number(process.env.PORT ?? 3002)

// Error monitoring. Without SENTRY_DSN this never initializes and every
// capture below is a no-op — dev and CI run clean without an account.
if (process.env.SENTRY_DSN) {
  Sentry.init({ dsn: process.env.SENTRY_DSN, environment: process.env.NODE_ENV })
}

const app = new Elysia()
  .use(
    cors({
      // Same reasoning as trustedOrigins in lib/auth.ts: a credentialed CORS
      // allowance for localhost is a free hole in production with no upside.
      origin: [WEB_URL, ...(process.env.NODE_ENV === "production" ? [] : ["http://localhost:3000"])],
      credentials: true,
      allowedHeaders: ["Content-Type", "Authorization"],
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    }),
  )
  .use(
    openapi({
      documentation: {
        info: { title: "Replyra API", version: "0.1.0" },
      },
    }),
  )
  // Обработчик ошибок объявлен ДО маршрутов и плагинов, и это обязательно.
  // Elysia отдаёт обработчик только тому, что зарегистрировано после него, а
  // плагин Bull Board ставит собственный onError и перехватывал разбор ошибок
  // у всего приложения. Пока этот блок стоял в конце цепочки, он не выполнялся
  // НИ РАЗУ: любое исключение уходило клиенту дефолтным ответом Elysia — с
  // текстом внутренней ошибки наружу, без строки в логе и без события в Sentry
  // (проверено запросом к заведомо падающему маршруту).
  .onError(({ code, error, set }) => {
    // NO_WORKSPACE — ожидаемый ответ (403), а не сбой. Логировать его стеком
    // до разбора кода значило печатать «ошибку» на каждый заход пользователя
    // без воркспейса и слать то же самое в Sentry. Сначала разбираем
    // ожидаемое, шумим только на действительно неожиданном.
    if (error instanceof Error && error.message === "NO_WORKSPACE") {
      set.status = 403
      return { error: "no_workspace" }
    }
    // Ожидаемые исходы, у которых Elysia уже формирует правильный ответ:
    // 422 с разбором невалидных полей, 404, 400 на битом теле. Возврат
    // undefined отдаёт их дефолтной обработке. Без этой ветки обработчик
    // подменял их на 500 — клиент переставал понимать, что именно не так,
    // а лог заполняли чужие сканеры, стучащиеся в несуществующие пути.
    if (
      code === "VALIDATION" ||
      code === "NOT_FOUND" ||
      code === "PARSE" ||
      code === "INVALID_COOKIE_SIGNATURE"
    ) {
      return
    }
    console.error(`[api] ${code}:`, error)
    Sentry.captureException(error)
    set.status = 500
    return { error: "internal" }
  })
  .get("/health", () => ({ status: "ok", ts: Date.now() }), {
    detail: { summary: "Health check", tags: ["system"] },
  })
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
    if (!isAdminEmail(session.user.email)) {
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
  .use(knowledgeModule)
  .use(billingModule)
  .use(paymeModule)
  .use(clickModule)
  .use(voiceModule)
  .use(widgetModule)
  .use(widgetAdminModule)
  .use(adminDataModule)
  .use(adminBoard)
  .listen(PORT)

export type App = typeof app

console.log(`🚀 Replyra API on http://localhost:${app.server?.port}`)
console.log(`   OpenAPI: http://localhost:${app.server?.port}/openapi`)
console.log(`   CORS:    ${WEB_URL}`)
