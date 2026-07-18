import { cors } from "@elysiajs/cors"
import { openapi } from "@elysiajs/openapi"
import * as Sentry from "@sentry/bun"
import { Elysia } from "elysia"
import { auth } from "./lib/auth"
import { adminBoard } from "./modules/admin"
import { agentsModule } from "./modules/agents"
import { authPlugin } from "./modules/auth/plugin"
import { billingModule } from "./modules/billing"
import { clickModule } from "./modules/billing/click"
import { paymeModule } from "./modules/billing/payme"
import { bitrix24Module } from "./modules/bitrix24"
import { chatModule } from "./modules/chat"
import { instagramModule } from "./modules/instagram"
import { knowledgeModule } from "./modules/knowledge"
import { metricsModule } from "./modules/metrics"
import { telegramModule } from "./modules/telegram"
import { voiceModule } from "./modules/voice"
import { whatsappModule } from "./modules/whatsapp"
import { workflowsModule } from "./modules/workflows"

const WEB_URL = process.env.WEB_URL ?? "http://localhost:3000"
const PORT = Number(process.env.PORT ?? 3002)

// Error monitoring. Without SENTRY_DSN this never initializes and every
// capture below is a no-op — dev and CI run clean without an account.
if (process.env.SENTRY_DSN) {
  Sentry.init({ dsn: process.env.SENTRY_DSN, environment: process.env.NODE_ENV })
}

function isAdminEmail(email: string | undefined): boolean {
  if (!email) return false
  const admins = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
  return admins.includes(email.toLowerCase())
}

const app = new Elysia()
  .use(
    cors({
      origin: [WEB_URL, "http://localhost:3000"],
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
  .use(telegramModule)
  .use(instagramModule)
  .use(whatsappModule)
  .use(bitrix24Module)
  .use(knowledgeModule)
  .use(billingModule)
  .use(paymeModule)
  .use(clickModule)
  .use(voiceModule)
  .use(adminBoard)
  .onError(({ code, error, set }) => {
    console.error(`[api] ${code}:`, error)
    if (error instanceof Error && error.message === "NO_WORKSPACE") {
      set.status = 403
      return { error: "no_workspace" }
    }
    Sentry.captureException(error)
    set.status = 500
    return { error: "internal" }
  })
  .listen(PORT)

export type App = typeof app

console.log(`🚀 Replyra API on http://localhost:${app.server?.port}`)
console.log(`   OpenAPI: http://localhost:${app.server?.port}/openapi`)
console.log(`   CORS:    ${WEB_URL}`)
