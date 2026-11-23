"use client"

import { Button } from "@/components/ui/button"
import { Link } from "@/i18n/routing"
import { ArrowRight } from "lucide-react"
import { useTranslations } from "next-intl"
import { useEffect, useState } from "react"
import StartLink from "./StartLink"
import { useAuthed } from "./useAuthed"

/**
 * Телефон: главное действие всегда под пальцем. Без панели кнопка уезжала
 * вверх вместе с первым экраном. Вошедшему — путь в кабинет, а не регистрация.
 *
 * Панель видна ровно там, где в шапке (LandingHeader) нет такой же кнопки:
 * до sm и не в низком горизонтальном окне. Телефон, повёрнутый набок (740×360),
 * получал шапку 69 px и панель 109 px — половину экрана под две одинаковые
 * кнопки. Условия видимости в обоих местах должны совпадать.
 *
 * Пока регистрация закрыта, панель ведёт в Telegram и не обещает «бесплатно,
 * без карты» — подключение по заявке (см. StartLink).
 */
export default function StickyCta({ signupsOpen }: { signupsOpen: boolean }) {
  const t = useTranslations("home")
  const authed = useAuthed()
  const [pricingVisible, setPricingVisible] = useState(false)

  useEffect(() => {
    const pricing = document.getElementById("pricing")
    if (!pricing || typeof IntersectionObserver === "undefined") return
    const observer = new IntersectionObserver(
      ([entry]) => setPricingVisible(Boolean(entry?.isIntersecting)),
      { rootMargin: "-35% 0px -35% 0px" },
    )
    observer.observe(pricing)
    return () => observer.disconnect()
  }, [])

  return (
    <div
      inert={pricingVisible}
      aria-hidden={pricingVisible || undefined}
      className="fixed inset-x-0 bottom-0 z-40 flex flex-col gap-2 border-t border-border bg-background/95 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur-md transition-[opacity,translate] duration-300 ease-out data-[pricing-visible]:pointer-events-none data-[pricing-visible]:translate-y-full data-[pricing-visible]:opacity-0 sm:hidden [@media(max-height:500px)_and_(orientation:landscape)]:hidden"
      data-pricing-visible={pricingVisible ? "" : undefined}
    >
      <Button asChild size="lg" className="w-full">
        {authed ? (
          <Link href="/app/dashboard">
            {t("nav.dashboard")}
            <ArrowRight className="size-[18px]" />
          </Link>
        ) : (
          <StartLink open={signupsOpen}>
            {signupsOpen ? t("hero.ctaStart") : t("closed.cta")}
            <ArrowRight className="size-[18px]" />
          </StartLink>
        )}
      </Button>
      {!authed && (
        <span className="text-center text-xs text-muted-foreground">
          {signupsOpen ? t("sticky.note") : t("closed.note")}
        </span>
      )}
    </div>
  )
}
