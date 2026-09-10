"use client"

import { useTheme } from "@/components/layout/ThemeProvider"
import { Moon, Sun } from "lucide-react"
import { useTranslations } from "next-intl"
import { useEffect, useState } from "react"

const CLS =
  "grid size-11 place-items-center rounded-full border border-border bg-card text-foreground/75 transition-colors hover:border-foreground/30 hover:text-foreground"

/** Тема кабинета одной кнопкой: иконка показывает, КУДА переключит. */
export default function ThemeToggle() {
  const [mounted, setMounted] = useState(false)
  const { resolvedTheme, setTheme } = useTheme()
  // Кнопка без видимой подписи: для скринридера её имя — единственное, что
  // есть. Раньше оно было зашито по-английски и на русском кабинете читалось
  // «Toggle theme».
  const t = useTranslations("topbar")

  useEffect(() => {
    setMounted(true)
  }, [])

  // До монтирования тема неизвестна — заглушка того же размера, без прыжка.
  if (!mounted) {
    return (
      <button type="button" className={CLS} aria-label={t("theme")}>
        <Sun className="size-[18px] opacity-50" />
      </button>
    )
  }

  const isDark = resolvedTheme === "dark"
  const label = isDark ? t("switchToLight") : t("switchToDark")
  return (
    <button
      type="button"
      onClick={() => setTheme(isDark ? "light" : "dark")}
      className={CLS}
      aria-label={label}
      title={label}
    >
      {isDark ? <Sun className="size-[18px]" /> : <Moon className="size-[18px]" />}
    </button>
  )
}
