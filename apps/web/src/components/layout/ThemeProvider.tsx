"use client"

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react"

/**
 * Своя замена next-themes. Библиотека рендерит инлайновый <script> внутри
 * клиентского дерева, на что React 19 сыплет в консоль «Encountered a script
 * tag while rendering React component», а релизов у неё не было больше года.
 * Здесь скрипта нет вовсе: мгновенное применение темы до первой отрисовки
 * делает инлайн-скрипт в серверном layout ([locale]/layout.tsx), а провайдер
 * только держит состояние и переключает класс на <html>.
 *
 * Контракт совпадает с next-themes ровно настолько, насколько мы им
 * пользовались: theme ('light'|'dark'|'system'), resolvedTheme, setTheme;
 * до монтирования оба значения undefined (SSR не знает localStorage) — все
 * потребители это уже обрабатывают mounted-гардами.
 */

type Theme = "light" | "dark" | "system"
type Resolved = "light" | "dark"

/** Должен совпадать с ключом в инлайн-скрипте серверного layout. */
const STORAGE_KEY = "replyra-theme"

type ThemeContextValue = {
  theme?: Theme
  resolvedTheme?: Resolved
  setTheme: (theme: Theme) => void
}

const ThemeContext = createContext<ThemeContextValue>({ setTheme: () => {} })

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext)
}

function readStored(): Theme {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw === "light" || raw === "dark" ? raw : "system"
  } catch {
    return "system"
  }
}

/** Смена класса глушит CSS-переходы на один кадр: без этого каждый элемент
 *  с transition «переливается» в новую тему вразнобой (как в next-themes
 *  disableTransitionOnChange). */
function applyResolved(resolved: Resolved) {
  const root = document.documentElement
  if (root.classList.contains(resolved)) return
  const mute = document.createElement("style")
  mute.appendChild(document.createTextNode("*,*::before,*::after{transition:none!important}"))
  document.head.appendChild(mute)
  root.classList.remove("light", "dark")
  root.classList.add(resolved)
  root.style.colorScheme = resolved
  // Принудительный reflow: глушилка должна отработать до её снятия.
  void window.getComputedStyle(root).transition
  setTimeout(() => document.head.removeChild(mute), 1)
}

export default function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<Theme | undefined>(undefined)
  const [system, setSystem] = useState<Resolved | undefined>(undefined)

  useEffect(() => {
    setThemeState(readStored())
    const mq = matchMedia("(prefers-color-scheme: dark)")
    const onMq = () => setSystem(mq.matches ? "dark" : "light")
    onMq()
    mq.addEventListener("change", onMq)
    // Тема, выбранная в одной вкладке, подхватывается остальными.
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) setThemeState(readStored())
    }
    window.addEventListener("storage", onStorage)
    return () => {
      mq.removeEventListener("change", onMq)
      window.removeEventListener("storage", onStorage)
    }
  }, [])

  const resolvedTheme = theme === undefined ? undefined : theme === "system" ? system : theme

  useEffect(() => {
    if (resolvedTheme) applyResolved(resolvedTheme)
  }, [resolvedTheme])

  const setTheme = useCallback((next: Theme) => {
    try {
      localStorage.setItem(STORAGE_KEY, next)
    } catch {
      // приватный режим без localStorage: тема живёт до перезагрузки
    }
    setThemeState(next)
  }, [])

  const value = useMemo(
    () => ({ theme, resolvedTheme, setTheme }),
    [theme, resolvedTheme, setTheme],
  )
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}
