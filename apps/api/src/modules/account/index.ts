import { Elysia, t } from "elysia"
import { isDeveloperEmail } from "../../lib/admin"
import { deleteUserAccount } from "../../services/account"
import { authPlugin } from "../auth/plugin"

/**
 * Удаление собственного аккаунта. Обещано на /data-deletion и требуется ревью
 * Meta: у пользователя должен быть способ забрать свои данные без переписки.
 */
export const accountModule = new Elysia({ prefix: "/account", tags: ["account"] })
  .use(authPlugin)
  .delete(
    "/",
    async ({ user, body, set }) => {
      // Подтверждение собственным email — вместо диалога «вы уверены?», который
      // проматывают не читая. Сверяем без учёта регистра и пробелов: человек
      // копирует адрес из шапки кабинета и приносит вместе с пробелом.
      if (body.confirmEmail.trim().toLowerCase() !== user.email.toLowerCase()) {
        set.status = 400
        return { error: "confirmation_mismatch" as const }
      }
      // Developer'а не удаляет никто, в том числе он сам. Роль developer — это
      // адрес в ADMIN_EMAILS, а не аккаунт: после удаления адрес освободился
      // бы, и полный доступ получил бы тот, кто первым на него зарегистрируется.
      // Консоль по той же причине не даёт удалить developer'а (checkBanAction).
      if (isDeveloperEmail(user.email)) {
        set.status = 409
        return { error: "protected_user" as const }
      }
      await deleteUserAccount(user.id)
      set.status = 204
    },
    {
      auth: true,
      body: t.Object({ confirmEmail: t.String({ minLength: 1, maxLength: 320 }) }),
      detail: { summary: "Delete own account and all workspace data", tags: ["account"] },
    },
  )
