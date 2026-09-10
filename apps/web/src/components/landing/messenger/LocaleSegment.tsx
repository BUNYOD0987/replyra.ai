"use client"

import { routing, usePathname, useRouter } from "@/i18n/routing"
import { cn } from "@/lib/utils"
import { useLocale } from "next-intl"
import { useTransition } from "react"

/**
 * Язык сайта одним нажатием: три коротких кода рядом, текущий залит.
 * Выпадающий список прятал выбор за лишним кликом, а на лендинге язык — первое,
 * что ищет узбекоязычный посетитель, открывший русскую версию по ссылке.
 *
 * Строку запроса переносим в новую локаль: на странице входа в ней лежит
 * ?next= (куда вернуть после входа), на лендинге — utm-метки рекламы.
 */
export default function LocaleSegment({ className }: { className?: string }) {
  const locale = useLocale()
  const router = useRouter()
  const pathname = usePathname()
  const [pending, startTransition] = useTransition()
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
          disabled={pending}
          onClick={() =>
            startTransition(() =>
              router.replace(`${pathname}${window.location.search}`, { locale: l }),
            )
          }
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
