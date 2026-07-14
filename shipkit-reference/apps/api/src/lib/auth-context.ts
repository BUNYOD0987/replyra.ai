import { Elysia } from "elysia";
import { auth } from "@workspace/auth";

/**
 * Auth context plugin - adds user and session to context using derive
 *
 * This makes user/session data available in all route handlers that use this plugin:
 * .get('/route', ({ user, session }) => { ... })
 */
export const authContext = new Elysia({ name: "auth-context" })
  .derive({ as: 'scoped' }, async ({ headers, request }) => {
    // Extract session from Better Auth
    const session = await auth.api.getSession({
      headers: headers as any
    });

    return {
      user: session?.user ?? null,
      session: session?.session ?? null,
      isAuthenticated: !!session?.user,
    };
  });
