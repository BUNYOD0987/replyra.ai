"use client"

import { useTheme } from "@/components/layout/ThemeProvider"
import { Moon, Sun } from "lucide-react"
import { useEffect, useState } from "react"

export default function ThemeToggle() {
  const [mounted, setMounted] = useState(false)
  const { resolvedTheme, setTheme } = useTheme()

  useEffect(() => {
    setMounted(true)
  }, [])

  // Avoid hydration mismatch — render placeholder until mounted
  if (!mounted) {
    return (
      <button
        type="button"
        className="size-8 rounded-lg border border-border grid place-items-center"
        aria-label="Toggle theme"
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
      aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
      title={isDark ? "Light mode" : "Dark mode"}
    >
      {isDark ? (
        <Sun className="size-4 text-primary" />
      ) : (
        <Moon className="size-4 text-muted-foreground" />
      )}
      <span className="sr-only">Toggle theme</span>
    </button>
  )
}
