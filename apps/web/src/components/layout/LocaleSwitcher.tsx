"use client"

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { routing, usePathname, useRouter } from "@/i18n/routing"
import { Check, Globe } from "lucide-react"
import { useLocale, useTranslations } from "next-intl"
import { useTransition } from "react"

const LABELS: Record<string, string> = {
  uz: "Oʻzbekcha",
  ru: "Русский",
  en: "English",
}

/**
 * Язык кабинета: круглая кнопка с глобусом и меню из трёх языков.
 * Строку запроса переносим — иначе смена языка сбрасывала открытый диалог
 * (?open=) и фильтры страницы.
 */
export default function LocaleSwitcher() {
  const locale = useLocale()
  const t = useTranslations("meta")
  const router = useRouter()
  const pathname = usePathname()
  const [pending, startTransition] = useTransition()

  function onSelect(next: string) {
    if (next === locale) return
    startTransition(() => {
      router.replace(`${pathname}${window.location.search}`, { locale: next as typeof locale })
    })
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          disabled={pending}
          aria-label={`${t("langLabel")}: ${locale.toUpperCase()}`}
          className="grid size-11 place-items-center rounded-full border border-border bg-card text-foreground/75 transition-colors hover:border-foreground/30 hover:text-foreground"
        >
          <Globe className="size-[18px]" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        {routing.locales.map((l) => (
          <DropdownMenuItem key={l} lang={l} onSelect={() => onSelect(l)}>
            <span className="flex-1">{LABELS[l]}</span>
            {l === locale && <Check className="size-4 text-link" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
