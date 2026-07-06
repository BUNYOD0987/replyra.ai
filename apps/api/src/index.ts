import { Elysia } from "elysia";
import { cors } from "@elysiajs/cors";
import { openapi } from "@elysiajs/openapi";
import { authPlugin } from "./modules/auth/plugin";
import { agentsModule } from "./modules/agents";
import { workflowsModule } from "./modules/workflows";
import { chatModule } from "./modules/chat";

const WEB_URL = process.env.WEB_URL ?? "http://localhost:3000";
const PORT = Number(process.env.PORT ?? 3002);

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
        info: { title: "Linza API", version: "0.1.0" },
      },
    }),
  )
  .get("/health", () => ({ status: "ok", ts: Date.now() }), {
    detail: { summary: "Health check", tags: ["system"] },
  })
  .use(authPlugin)
  .use(agentsModule)
  .use(workflowsModule)
  .use(chatModule)
  .onError(({ code, error, set }) => {
    console.error(`[api] ${code}:`, error);
    if (error instanceof Error && error.message === "NO_WORKSPACE") {
      set.status = 403;
      return { error: "no_workspace" };
    }
    set.status = 500;
    return { error: "internal" };
  })
  .listen(PORT);

export type App = typeof app;

console.log(`🚀 Linza API on http://localhost:${app.server?.port}`);
console.log(`   OpenAPI: http://localhost:${app.server?.port}/openapi`);
console.log(`   CORS:    ${WEB_URL}`);
