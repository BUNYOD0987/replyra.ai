import { Elysia } from "elysia";
import { authContext } from "./auth-context";
import { auth } from "@workspace/auth";

export interface RBACOptions {
  permission?: Record<string, string[]>;
}

/**
 * RBAC plugin with macro support for Elysia
 *
 * IMPORTANT: This plugin depends on authContext plugin being used first!
 *
 * Usage:
 * .use(authContext)
 * .use(rbacPlugin)
 * .get('/admin', handler, { isAuthenticated: true })
 * .get('/admin-only', handler, { rbac: { roles: ['admin'] } })
 */
export const rbacPlugin = new Elysia({ name: "rbac" })
  .use(authContext)
  .macro({
    /**
     * Macro to require authentication
     * Usage: .get('/protected', handler, { isAuthenticated: true })
     */
    isAuthenticated(enabled: boolean) {
      if (!enabled) return;

      return {
        beforeHandle({ user, isAuthenticated, set }) {
          if (!isAuthenticated || !user) {
            set.status = 401;
            return {
              success: false,
              message: "Unauthorized - authentication required",
            };
          }
        }
      };
    },

    /**
     * Macro to require specific roles or permissions
     * Usage: .get('/admin', handler, { rbac: { roles: ['admin', 'moderator'] } })
     */
    rbac(options: RBACOptions) {
      if (!options) return;

      return {
        async beforeHandle({ user, isAuthenticated, set, request }) {
          if (!isAuthenticated || !user) {
            set.status = 401;
            return {
              success: false,
              message: "Unauthorized - authentication required",
            };
          }


          // TODO: Implement permission checking when permission system is ready
          if (options.permission && Object.keys(options.permission).length > 0) {
            // For now, just log a warning
            const data = await auth.api.userHasPermission({
              headers: request.headers,
              body: {
                  permission: options.permission,
              },
            });

            if (!data.success) {
              set.status = 403;
              return {
                success: false,
                message: "Forbidden - insufficient permissions",
              };
            }
          }
        }
      };
    }
  })