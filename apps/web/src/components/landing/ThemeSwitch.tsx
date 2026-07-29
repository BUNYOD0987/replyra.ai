"use client"

import { useTheme } from "@/components/layout/ThemeProvider"
import { Monitor, Moon, Sun } from "lucide-react"
import { useTranslations } from "next-intl"
import { useEffect, useState } from "react"

const MODES = [
  { value: "system", icon: Monitor, key: "themeSystem" },
  { value: "light", icon: Sun, key: "themeLight" },
  { value: "dark", icon: Moon, key: "themeDark" },
] as const

export default function ThemeSwitch() {
  const t = useTranslations("footer")
  const { theme, setTheme } = useTheme()
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])

  return (
    <div
      aria-label={t("themeLabel")}
      className="inline-flex items-center rounded-full border border-[var(--lp-line)] p-0.5"
    >
      {MODES.map(({ value, icon: Icon, key }) => {
        const active = mounted && theme === value
        return (
          // Custom-styled segmented theme switch. Uses aria-pressed (toggle
          // button semantics) rather than role=radio, which avoids forcing a
          // native <input type="radio"> that can't render the icon-only design.
          <button
            key={value}
            type="button"
            aria-pressed={active}
            aria-label={t(key)}
            onClick={() => setTheme(value)}
            className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors duration-300 ease-[var(--lp-ease)] ${
              active
                ? "bg-[var(--lp-ink)]/8 text-[var(--lp-ink)] shadow-[inset_0_0_0_1px_var(--lp-line)]"
                : "text-[var(--lp-muted)] hover:text-[var(--lp-ink)]"
            }`}
          >
            <Icon className="h-4 w-4" strokeWidth={1.8} aria-hidden />
          </button>
        )
      })}
    </div>
  )
}
