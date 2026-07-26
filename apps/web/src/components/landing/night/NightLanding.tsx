"use client"

import { usePathname, useRouter } from "@/i18n/routing"
import { useEffect, useRef } from "react"
import { nightExtraI18n, nightHtml } from "./night-html"
import { initNight } from "./night-runtime"

/**
 * Лендинг «Одна ночь» — порт выбранного владельцем концепта C.
 *
 * Разметка приходит строкой (SSR отдаёт её как есть), вся жизнь — звёздное
 * небо, часы, ночная смена телефона, демо-диалог, i18n-переключатель —
 * в initNight, портированном из концепта. React здесь только монтирует
 * и корректно разбирает сцену; правки дизайна делаются в источнике
 * (docs/concepts/landing-night) и переносятся генератором.
 */
export default function NightLanding({
  locale,
  fontClass,
}: {
  locale: string
  fontClass: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const router = useRouter()
  const pathname = usePathname()

  useEffect(() => {
    if (!ref.current) return
    return initNight(ref.current, locale, {
      apiUrl: process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3002",
      extraI18n: nightExtraI18n(),
      // Смена языка — переход, а не подмена текста: разметка приезжает с
      // сервера уже переведённой, и переводить в браузере больше нечего.
      onLocale: (next: string) => router.replace(pathname, { locale: next as "uz" | "ru" | "en" }),
    })
  }, [locale, router, pathname])

  return (
    <div
      ref={ref}
      className={`night-root ${fontClass}`}
      // Статичная строка из night-html.ts (наш же сгенерированный код), не
      // пользовательский ввод.
      // biome-ignore lint/security/noDangerouslySetInnerHtml: разметка — наша константа из генератора, не пользовательский ввод
      dangerouslySetInnerHTML={{ __html: nightHtml(locale) }}
    />
  )
}
