"use client"

import { useEffect, useRef } from "react"
import { nightHtml } from "./night-html"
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

  useEffect(() => {
    if (!ref.current) return
    return initNight(ref.current, locale)
  }, [locale])

  return (
    <div
      ref={ref}
      className={`night-root ${fontClass}`}
      // Статичная строка из night-html.ts (наш же сгенерированный код), не
      // пользовательский ввод.
      dangerouslySetInnerHTML={{ __html: nightHtml(locale) }}
    />
  )
}
