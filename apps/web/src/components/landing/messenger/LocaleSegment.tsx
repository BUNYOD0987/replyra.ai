"use client"

import { routing, usePathname } from "@/i18n/routing"
import { switchLocale } from "@/i18n/switch-locale"
import { cn } from "@/lib/utils"
import { useLocale, useTranslations } from "next-intl"

/**
 * Язык сайта одним нажатием: три коротких кода рядом, текущий залит.
 * Выпадающий список прятал выбор за лишним кликом, а на лендинге язык — первое,
 * что ищет узбекоязычный посетитель, открывший русскую версию по ссылке.
 *
 * Переключение — полной загрузкой страницы (почему — см. switchLocale).
 * Строку запроса переносим в новую локаль: на странице входа в ней лежит
 * ?next= (куда вернуть после входа), на лендинге — utm-метки рекламы.
 *
 * Кнопки до lg — 44 px под палец (меню шапки, вход, регистрация); в шапке
 * десктопа, где сегмент стоит рядом с кнопками высотой 44, — 36 px.
 */
export default function LocaleSegment({ className }: { className?: string }) {
  const locale = useLocale()
  const t = useTranslations("meta")
  const pathname = usePathname()
  return (
    <fieldset
      aria-label={t("langLabel")}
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
            "h-11 min-w-11 rounded-full px-3.5 lg:h-9 lg:min-w-10 lg:px-3 text-[13px] font-bold uppercase transition-colors",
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
