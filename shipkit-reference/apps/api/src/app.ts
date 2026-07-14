import { Elysia } from "elysia";
import { v1Controllers } from "./modules/v1/controllers";
import { cors } from "@elysiajs/cors";
import { auth } from "@workspace/auth";

export const app = new Elysia()
  .use(
    cors({
      origin: [
        "http://localhost:3000", // Next.js dev server
        "http://localhost:3001", // API server (same-origin)
        "http://localhost:3002", // Web server
        'http://localhost:3003', // Admin server
        'http://localhost:3004', // Web server
      ],
      credentials: true, // Required for cookies
      allowedHeaders: ["Content-Type", "Authorization"],
      methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS", "PATCH"],
    })
  )
  // Mount Better Auth handler - automatically handles all /api/auth/* routes
  .mount(auth.handler)
  // Your existing controllers
  .use(v1Controllers);

export type App = typeof app;