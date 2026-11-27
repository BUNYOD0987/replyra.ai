import { Elysia, t } from "elysia"
import { countBroadcastTargets, sendBroadcast } from "../../services/broadcast"
import { requireUserWorkspace } from "../../services/workspace"
import { authPlugin } from "../auth/plugin"

/**
 * Рассылка клиентам Telegram из диалогов. Только текст, только боты —
 * MVP. UI — кнопка «Рассылка» на странице «Диалоги».
 */
export const broadcastModule = new Elysia({ prefix: "/broadcast", tags: ["broadcast"] })
  .use(authPlugin)
  // GET /broadcast/preview — сколько клиентов получит сообщение.
  .get(
    "/preview",
    async ({ user }) => {
      const ws = await requireUserWorkspace(user.id)
      return { count: await countBroadcastTargets(ws.id) }
    },
    { auth: true },
  )
  // POST /broadcast/send — отправить (текст 1..3000).
  .post(
    "/send",
    async ({ user, body }) => {
      const ws = await requireUserWorkspace(user.id)
      const text = body.text.trim()
      if (text.length < 2) return { error: "Слишком короткий текст" }
      return sendBroadcast(ws.id, text)
    },
    { auth: true, body: t.Object({ text: t.String({ maxLength: 3000 }) }) },
  )
