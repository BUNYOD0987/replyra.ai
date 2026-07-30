"use client"

import { useTheme } from "@/components/layout/ThemeProvider"
import { Moon, Sun } from "lucide-react"
import { useTranslations } from "next-intl"
import { useEffect, useState } from "react"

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

  // Avoid hydration mismatch — render placeholder until mounted
  if (!mounted) {
    return (
      <button
        type="button"
        className="size-8 rounded-lg border border-border grid place-items-center"
        aria-label={t("theme")}
      >
        <Sun className="size-4 opacity-50" />
      </button>
    )
  }

  const isDark = resolvedTheme === "dark"

  return (
    <button
      type="button"
      onClick={() => setTheme(isDark ? "light" : "dark")}
      className="size-8 rounded-lg border border-border grid place-items-center transition-all duration-300 hover:bg-accent"
      aria-label={isDark ? t("switchToLight") : t("switchToDark")}
      title={isDark ? t("light") : t("dark")}
    >
      {isDark ? (
        <Sun className="size-4 text-primary" />
      ) : (
        <Moon className="size-4 text-muted-foreground" />
      )}
      <span className="sr-only">{isDark ? t("switchToLight") : t("switchToDark")}</span>
    </button>
  )
}
