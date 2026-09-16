"use client"

import { Button } from "@/components/ui/button"
import { Link } from "@/i18n/routing"
import { ArrowRight } from "lucide-react"
import { useTranslations } from "next-intl"
import { useAuthed } from "./useAuthed"

/**
 * Телефон: главное действие всегда под пальцем. Без панели кнопка уезжала
 * вверх вместе с первым экраном. Вошедшему — путь в кабинет, а не регистрация.
 *
 * Панель видна ровно там, где в шапке (LandingHeader) нет такой же кнопки:
 * до sm и не в низком горизонтальном окне. Телефон, повёрнутый набок (740×360),
 * получал шапку 69 px и панель 109 px — половину экрана под две одинаковые
 * кнопки. Условия видимости в обоих местах должны совпадать.
 */
export default function StickyCta() {
  const t = useTranslations("home")
  const authed = useAuthed()
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 flex flex-col gap-2 border-t border-border bg-background/95 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur-md sm:hidden [@media(max-height:500px)_and_(orientation:landscape)]:hidden">
      <Button asChild size="lg" className="w-full">
        <Link href={authed ? "/app/dashboard" : "/signup"}>
          {authed ? t("nav.dashboard") : t("hero.ctaStart")}
          <ArrowRight className="size-[18px]" />
        </Link>
      </Button>
      {!authed && (
        <span className="text-center text-xs text-muted-foreground">{t("sticky.note")}</span>
      )}
    </div>
  )
}
