import { cache } from "react"
import { serverApi } from "./api-server"
import type { SetupState } from "./setup-steps"
import { waitsForHuman } from "./waiting"

/**
 * Данные кабинета, которые нужны и оболочке (меню), и странице — один запрос
 * на рендер благодаря React cache.
 *
 * Раньше меню добирало их из браузера уже после загрузки: подписку для
 * карточки «Сообщения» и 50 диалогов для бейджа «ждут ответа». Из Ташкента
 * каждый такой запрос — путь до API в Германии, 0,4–0,8 с с установкой
 * соединения, и карточка с бейджем появлялись позже остальной страницы.
 * Сервер во Франкфурте ходит к API за миллисекунды — отдаём всё сразу.
 */

export type Subscription = {
  plan: string
  messageQuota: number
  usage: number
  periodEnd?: string | null
}

export const getSubscription = cache(async (): Promise<Subscription | null> => {
  try {
    const { data } = await (await serverApi()).billing.subscription.get()
    return (data as Subscription | undefined) ?? null
  } catch {
    return null
  }
})

/**
 * Что уже настроено — для полоски шагов мастера запуска (SetupSteps).
 * null — API не ответил: полоска рисуется без отметок, страница не падает.
 */
export const getSetupState = cache(async (): Promise<SetupState | null> => {
  try {
    const { data } = await (await serverApi()).metrics.setup.get()
    return data && "agents" in data ? data : null
  } catch {
    return null
  }
})

export const getConversationList = cache(async () => {
  try {
    const { data } = await (await serverApi()).conversations.get({ query: { limit: "50" } })
    return Array.isArray(data) ? data : null
  } catch {
    return null
  }
})

/**
 * Агент по id — один запрос на рендер: его ждут и заголовок вкладки
 * (generateMetadata), и сама страница редактора или песочницы. Удалённый или
 * чужой агент — 404, и заголовок обязан говорить то же, что и страница.
 */
export const getAgentById = cache(async (id: string) => (await serverApi()).agents({ id }).get())

/** «Ждёт человека»: диалог у человека, а человек ещё не ответил (lib/waiting). */
export async function getWaitingConversations() {
  const list = await getConversationList()
  return list ? list.filter(waitsForHuman) : null
}
