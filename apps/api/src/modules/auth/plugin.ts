import { Elysia } from "elysia";
import { auth } from "../../lib/auth";

/**
 * Auth plugin: mounts better-auth handler AND exposes an `auth: true` macro
 * that guards protected routes by resolving the session and injecting
 * `{ user, session }` into the handler context.
 *
 * Usage on a route: `{ auth: true }` → if no session, returns 401; otherwise
 * `user` and `session` are available in the handler.
 */
export const authPlugin = new Elysia({ name: "auth" })
  .mount(auth.handler)
  .macro({
    auth: {
      async resolve({ status, request: { headers } }) {
        const session = await auth.api.getSession({ headers });
        if (!session) {
          return status(401, { error: "unauthorized" });
        }
        return {
          user: session.user,
          session: session.session,
        };
      },
    },
  });
