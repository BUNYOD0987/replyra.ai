import { createAccessControl } from "better-auth/plugins/access";

/**
 * Access Control для Better Auth Admin плагина
 * Определяет все permissions в системе
 */

// Определяем все statements (ресурсы и действия)
export const statements = {
  // Admin permissions
  user: ["create", "list", "read", "update", "delete", "set-role", "ban"],
  session: ["list", "revoke"],

  // Content permissions
  content: ["create", "read", "update", "delete", "publish"],

  // Posts permissions (демо-сущность для CRUD)
  posts: ["create", "list", "read", "update", "delete", "publish"],

  // Roles permissions (для управления ролями)
  role: ["create", "read", "update", "delete"],
  dashboard: ["access"],
} as const;

// Создаем Access Control
export const ac = createAccessControl(statements);

// Определяем роли с их правами
export const roles = {
  // Admin - полный доступ
  admin: ac.newRole({
    user: ["create", "list", "read", "update", "delete", "set-role", "ban"],
    session: ["list", "revoke"],
    content: ["create", "read", "update", "delete", "publish"],
    posts: ["create", "list", "read", "update", "delete", "publish"],
    role: ["create", "read", "update", "delete"],
    dashboard: ["access"],
  }),

  // Moderator - управление контентом и просмотр пользователей
  moderator: ac.newRole({
    user: ["list", "read"],
    session: ["list"],
    content: ["create", "read", "update", "delete", "publish"],
    posts: ["create", "list", "read", "update", "delete", "publish"],
  }),

  // User - базовый доступ к контенту
  user: ac.newRole({
    content: ["create", "read", "update"],
    posts: ["create", "list", "read", "update"],
  }),
};

// Экспортируем типы для TypeScript
export type Statements = typeof statements;
export type Roles = keyof typeof roles;
