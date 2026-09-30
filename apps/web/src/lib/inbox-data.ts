import "server-only"
import { getFormatter } from "next-intl/server"
import { serverApi } from "./api-server"
import { fetchInboxWindow } from "./inbox-window"

/**
 * Окно инбокса с готовыми подписями времени — одно на страницу «Диалоги» и на
 * её автообновление (conversations/feed), чтобы подписи не разъехались.
 *
 * Подписи считает сервер: в браузере бывают урезанные языковые данные, и
 * узбекское «4 soat oldin» превращалось там в «-4 h» — с расхождением
 * гидратации в придачу. У Node полный ICU. Язык передаётся явно: у обработчика
 * маршрута нет разметки страницы, из которой next-intl взял бы его сам.
 */
export async function loadInboxWindow(locale: string, size: number) {
  const api = await serverApi()
  const win = await fetchInboxWindow(size, async (limit, offset) => {
    const { data } = await api.conversations.get({
      query: { limit: String(limit), offset: String(offset) },
    })
    return Array.isArray(data) ? data : null
  })
  if (!win) return null

  const format = await getFormatter({ locale })
  const now = new Date()
  return {
    hasMore: win.hasMore,
    items: win.items.map((c) => ({
      ...c,
      when: format.relativeTime(new Date(c.lastMessageAt), { now, style: "short" }),
      startedLabel: format.dateTime(new Date(c.startedAt), {
        day: "numeric",
        month: "long",
        hour: "2-digit",
        minute: "2-digit",
      }),
    })),
  }
}

export type InboxWindow = NonNullable<Awaited<ReturnType<typeof loadInboxWindow>>>
