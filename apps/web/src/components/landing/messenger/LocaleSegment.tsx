"use client"

import { routing, usePathname } from "@/i18n/routing"
import { switchLocale } from "@/i18n/switch-locale"
import { cn } from "@/lib/utils"
import { useLocale } from "next-intl"

/**
 * Язык сайта одним нажатием: три коротких кода рядом, текущий залит.
 * Выпадающий список прятал выбор за лишним кликом, а на лендинге язык — первое,
 * что ищет узбекоязычный посетитель, открывший русскую версию по ссылке.
 *
 * Переключение — полной загрузкой страницы (почему — см. switchLocale).
 * Строку запроса переносим в новую локаль: на странице входа в ней лежит
 * ?next= (куда вернуть после входа), на лендинге — utm-метки рекламы.
 */
export default function LocaleSegment({ className }: { className?: string }) {
  const locale = useLocale()
  const pathname = usePathname()
  return (
    <fieldset
      aria-label="Language"
      className={cn(
        "inline-flex min-w-0 gap-0.5 rounded-full border border-border bg-card p-1",
        className,
      )}
    >
      {routing.locales.map((l) => (
        <button
          key={l}
          type="button"
          lang={l}
          aria-pressed={l === locale}
          onClick={() => {
            if (l !== locale) switchLocale(pathname, l)
          }}
          className={cn(
            "h-9 min-w-10 rounded-full px-3 text-[13px] font-bold uppercase transition-colors",
            l === locale
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {l}
        </button>
      ))}
    </fieldset>
  )
}
