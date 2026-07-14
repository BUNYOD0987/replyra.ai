import Elysia, { Context } from "elysia";
import { drizzleDb } from "@workspace/db";
import { cache } from "@workspace/cache";
import { authContext } from "./auth-context";

/**
 * Global context plugin with database, cache, and auth
 *
 * Usage:
 * .use(ctx) // Adds drizzle, cache, user, session, isAuthenticated to context
 */
export const ctx = new Elysia({
  name: "@app/ctx",
})
  .decorate("drizzle", drizzleDb)
  .decorate("cache", cache)
  .use(authContext)
  .as('global');

export type ContextType = Context<any, any, any>;

// Re-export authContext for standalone use
export { authContext } from "./auth-context";