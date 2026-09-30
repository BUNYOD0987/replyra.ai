"use client"

import { usePathname } from "@/i18n/routing"
import { api } from "@/lib/api"
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react"

/** Не чаще раза в 30 с: список диалогов — три запроса к базе. */
const WAITING_TTL_MS = 30_000

const WaitingContext = createContext(0)
/** Кто знает число точнее — «Диалоги» с автообновлением — сообщает его сюда. */
const SetWaitingContext = createContext<((count: number) => void) | null>(null)

/**
 * Сколько диалогов ждут человека — одно число на весь кабинет: бейдж в меню,
 * нижняя панель на телефоне и счётчик во вкладке браузера.
 *
 * «Ждёт» — диалог передан владельцу, последнее слово за клиентом (одного
 * handoff мало — он остаётся и после ответа оператора). Первое значение
 * приходит с сервера вместе со страницей; дальше перепроверяем при переходах
 * между страницами — ответив в «Диалогах», владелец видит, как бейдж гаснет.
 */
export function WaitingCountProvider({
  initial,
  children,
}: {
  initial: number | null
  children: React.ReactNode
}) {
  const pathname = usePathname()
  const [count, setCount] = useState(initial ?? 0)
  const last = useRef(initial == null ? 0 : Date.now())

  // biome-ignore lint/correctness/useExhaustiveDependencies: pathname — повод перепроверить
  useEffect(() => {
    if (Date.now() - last.current < WAITING_TTL_MS) return
    last.current = Date.now()
    let alive = true
    api.conversations
      .get({ query: { limit: "50" } })
      .then(({ data }) => {
        if (!alive || !Array.isArray(data)) return
        setCount(data.filter((c) => c.status === "handoff" && c.lastRole === "user").length)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [pathname])

  // Счётчик во вкладке: «(2) Диалоги · Replyra». Кабинет часто открыт фоновой
  // вкладкой — так видно, что клиент ждёт, не переключаясь. Next меняет
  // заголовок при переходах сам, поэтому следим за <title> и возвращаем
  // приставку, если её стёрли.
  useEffect(() => {
    const apply = () => {
      const base = document.title.replace(/^\(\d+\)\s*/, "")
      const want = count > 0 ? `(${count}) ${base}` : base
      if (document.title !== want) document.title = want
    }
    apply()
    const title = document.querySelector("title")
    if (!title) return
    const obs = new MutationObserver(apply)
    obs.observe(title, { childList: true, characterData: true, subtree: true })
    return () => obs.disconnect()
  }, [count])

  // Свежее число от «Диалогов»: они опрашивают сервер сами, и бейдж в меню
  // не должен ждать перехода на другую страницу. Отметка времени — чтобы
  // переход сразу после этого не перепроверял зря.
  const report = useCallback((next: number) => {
    last.current = Date.now()
    setCount(next)
  }, [])

  return (
    <SetWaitingContext.Provider value={report}>
      <WaitingContext.Provider value={count}>{children}</WaitingContext.Provider>
    </SetWaitingContext.Provider>
  )
}

export function useWaitingCount(): number {
  return useContext(WaitingContext)
}

/** Сообщить свежее число; вне кабинета (без провайдера) — null. */
export function useReportWaitingCount(): ((count: number) => void) | null {
  return useContext(SetWaitingContext)
}
