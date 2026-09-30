"use client"

import { useTheme } from "@/components/layout/ThemeProvider"
import { cn } from "@/lib/utils"
import { Monitor, Moon, Sun } from "lucide-react"
import { useTranslations } from "next-intl"
import { useEffect, useState } from "react"

const MODES = [
  { value: "system", icon: Monitor, key: "themeSystem" },
  { value: "light", icon: Sun, key: "themeLight" },
  { value: "dark", icon: Moon, key: "themeDark" },
] as const

/** Тема сайта в подвале: системная, светлая, тёмная. Кнопки до lg по 44 px — под палец. */
export default function ThemeSwitch() {
  const t = useTranslations("footer")
  const { theme, setTheme } = useTheme()
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])

  return (
    <fieldset
      aria-label={t("themeLabel")}
      className="min-w-0 inline-flex items-center gap-0.5 rounded-full border border-border bg-card p-1"
    >
      {MODES.map(({ value, icon: Icon, key }) => {
        const active = mounted && theme === value
        return (
          <button
            key={value}
            type="button"
            aria-pressed={active}
            aria-label={t(key)}
            onClick={() => setTheme(value)}
            className={cn(
              "flex size-11 items-center justify-center rounded-full transition-colors lg:size-9",
              active
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon className="size-4" strokeWidth={1.8} aria-hidden />
          </button>
        )
      })}
    </fieldset>
  )
}
