"use client"

import { Button } from "@/components/ui/button"
import { authClient } from "@/lib/auth-client"
import { SESSION_EXPIRED_EVENT, currentLoginPath } from "@/lib/session-expiry"
import { LogIn } from "lucide-react"
import { useTranslations } from "next-intl"
import { useEffect, useState } from "react"

/**
 * «Сессия истекла — войдите снова» поверх любой страницы кабинета.
 *
 * Раньше на 401 каждая форма писала своё «не получилось — попробуйте ещё
 * раз», и человек жал «Сохранить» снова и снова: повтор без сессии
 * бесполезен, а при следующем переходе его выбрасывало на вход вместе с
 * набранной инструкцией агента. Теперь любой 401 от API (lib/api.ts) поднимает
 * эту плашку. Сами на вход не уводим — несохранённое остаётся на экране:
 * можно войти в новой вкладке, вернуться и повторить. Как только сессия снова
 * есть (проверяем при возврате на вкладку), плашка исчезает.
 */
export default function SessionExpiredNotice() {
  const t = useTranslations("common")
  const [expired, setExpired] = useState(false)

  useEffect(() => {
    const onExpired = () => setExpired(true)
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired)
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired)
  }, [])

  useEffect(() => {
    if (!expired) return
    let alive = true
    const recheck = async () => {
      if (document.visibilityState !== "visible") return
      const res = await authClient.getSession().catch(() => null)
      if (alive && res?.data?.user) setExpired(false)
    }
    window.addEventListener("focus", recheck)
    document.addEventListener("visibilitychange", recheck)
    return () => {
      alive = false
      window.removeEventListener("focus", recheck)
      document.removeEventListener("visibilitychange", recheck)
    }
  }, [expired])

  // Пока плашка видна, ошибки форм прячутся (globals.css): на 401 каждая
  // писала своё «попробуйте ещё раз» рядом с «войдите снова», а повтор без
  // сессии бесполезен. Сессия вернулась — ошибка формы снова видна, и тогда
  // её совет уже верен.
  useEffect(() => {
    document.documentElement.toggleAttribute("data-session-expired", expired)
    return () => document.documentElement.removeAttribute("data-session-expired")
  }, [expired])

  if (!expired) return null

  return (
    <div
      role="alert"
      data-session-notice
      className="sticky top-16 z-20 flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-destructive/40 bg-background px-4 py-3 lg:px-8"
    >
      <LogIn className="size-5 shrink-0 text-destructive" aria-hidden />
      <div className="min-w-0 flex-1 basis-60">
        <p className="text-[15px] font-bold text-foreground">{t("sessionExpiredTitle")}</p>
        <p className="mt-0.5 text-sm leading-snug text-muted-foreground">
          {t("sessionExpiredDesc")}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => window.location.assign(currentLoginPath())}>
          {t("sessionExpiredLogin")}
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => window.open(currentLoginPath(), "_blank", "noopener")}
        >
          {t("sessionExpiredNewTab")}
        </Button>
      </div>
    </div>
  )
}
