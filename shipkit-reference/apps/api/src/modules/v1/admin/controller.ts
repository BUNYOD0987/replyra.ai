import Elysia from "elysia";
import { ctx } from "../../../lib/context";
import { rbacPlugin } from "../../../lib/rbac";

/**
 * Admin Controller для работы с Better Auth Admin plugin
 *
 * ВАЖНО: Большинство admin методов уже доступны через Better Auth:
 * - POST /api/admin/create-user
 * - GET /api/admin/list-users
 * - PATCH /api/admin/update-user
 * - DELETE /api/admin/remove-user
 * - PATCH /api/admin/set-role
 * - POST /api/admin/ban-user
 * - POST /api/admin/unban-user
 * - POST /api/admin/impersonate-user
 * - GET /api/admin/list-user-sessions
 * - POST /api/admin/revoke-user-session
 *
 * Этот контроллер содержит только дополнительные кастомные эндпоинты
 */

export const adminController = new Elysia({
  name: "adminController",
  prefix: "/admin",
})
  .use(ctx)
  .use(rbacPlugin)

  // Дополнительный эндпоинт: получить текущего пользователя с ролями
  .get(
    "/me",
    async ({ user, session, isAuthenticated }) => {
      // user, session, isAuthenticated are now available from authContext
      if (!isAuthenticated || !user) {
        throw new Error("Unauthorized");
      }

      return {
        user,
        session,
      };
    },
    {
      isAuthenticated: true,
      detail: {
        tags: ["Admin"],
        summary: "Get current admin user with session",
        description: "Returns current authenticated admin user",
      },
    }
  )

  // Проверка прав доступа (для middleware)
  .get(
    "/check-access",
    async ({ user, isAuthenticated }) => {
      // user and isAuthenticated are now available from authContext
      if (!isAuthenticated || !user) {
        throw new Error("Unauthorized");
      }

      const userRole = user.role || "user";
      const roles = userRole.split(",");

      // Проверяем, есть ли admin или moderator роль
      const hasAccess = roles.includes("admin") || roles.includes("moderator");

      if (!hasAccess) {
        throw new Error("Forbidden - requires admin or moderator role");
      }

      return {
        hasAccess: true,
        userId: user.id,
        roles,
      };
    },
    {
      rbac: {
        permission: { "dashboard": ["access"] },
      },
      detail: {
        tags: ["Admin"],
        summary: "Check admin access",
        description: "Checks if user has admin or moderator role",
      },
    }
  );

// NOTE: Остальные методы предоставляются автоматически Better Auth Admin:
// - admin.createUser()
// - admin.listUsers()
// - admin.updateUser()
// - admin.removeUser()
// - admin.setRole()
// - admin.banUser()
// - admin.unbanUser()
// - admin.impersonateUser()
// - admin.listUserSessions()
// - admin.revokeUserSession()
// - admin.revokeUserSessions()
//
// Используйте их через authClient.admin.* на клиенте
// или auth.api.* на сервере
