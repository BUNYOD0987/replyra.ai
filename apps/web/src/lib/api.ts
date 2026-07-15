import { treaty } from "@elysiajs/eden";
import type { App } from "@replyra/api";

/**
 * Eden Treaty client — type-safe RPC to the Elysia API.
 * Types are inferred from `App` exported by @replyra/api.
 */
export const api = treaty<App>(
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3011",
  // Send the better-auth session cookie on cross-origin (3000 → API) requests.
  // Without this, protected mutations (agents, etc.) hit the auth guard as 401.
  { fetch: { credentials: "include" } },
);
