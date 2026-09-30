"use client"

import Wordmark from "@/components/layout/Wordmark"
import { Button } from "@/components/ui/button"
import { Link } from "@/i18n/routing"
import { Menu, X } from "lucide-react"
import { useTranslations } from "next-intl"
import { useState } from "react"
import LocaleSegment from "./LocaleSegment"
import StartLink from "./StartLink"
import { useAuthed } from "./useAuthed"

/**
 * Шапка лендинга. «Начать бесплатно» — прямо здесь: раньше в шапке было только
 * «Войти», и главное действие страницы появлялось лишь на первом экране.
 *
 * Вошедшему вместо «Войти» и «Начать бесплатно» — одна кнопка «Панель
 * управления» (проверка сессии — общая с липкой кнопкой, см. useAuthed).
 *
 * Та же шапка стоит на вторичных страницах: там пункты меню ведут на секции
 * главной (`/#pricing`), а на самой главной — якорем без перехода (`home`).
 *
 * signupsOpen — от сервера (lib/signups.ts): пока регистрация закрыта, кнопка
 * ведёт в Telegram и называется иначе (см. StartLink).
 */
export default function LandingHeader({
  home = false,
  signupsOpen,
}: { home?: boolean; signupsOpen: boolean }) {
  const t = useTranslations("home.nav")
  const tClosed = useTranslations("home.closed")
  const [open, setOpen] = useState(false)
  const authed = useAuthed()

  const links = [
    { id: "demo", label: t("demo") },
    { id: "industries", label: t("industries") },
    { id: "pricing", label: t("pricing") },
    { id: "faq", label: t("faq") },
  ].map((l) => ({ href: home ? `#${l.id}` : `/#${l.id}`, label: l.label }))
  const NavLink = home ? "a" : Link

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/90 backdrop-blur-md">
      <div className="mx-auto flex h-[68px] max-w-[1440px] items-center gap-6 px-5 lg:h-[76px] lg:gap-10 lg:px-20">
        <Link href="/" className="text-[19px] lg:text-xl">
          <Wordmark />
        </Link>
        <nav className="hidden flex-1 gap-7 text-[15px] font-medium text-muted-foreground lg:flex">
          {links.map((l) => (
            <NavLink key={l.href} href={l.href} className="transition-colors hover:text-foreground">
              {l.label}
            </NavLink>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2 lg:ml-0">
          <LocaleSegment className="hidden lg:inline-flex" />
          {authed ? (
            <Button asChild>
              <Link href="/app/dashboard">{t("dashboard")}</Link>
            </Button>
          ) : (
            <>
              <Button asChild variant="ghost">
                <Link href="/login">{t("login")}</Link>
              </Button>
              {/* С sm и в низком горизонтальном окне — вместо липкой панели
                  внизу (StickyCta), условия видимости у них общие. */}
              <Button
                asChild
                className="hidden sm:inline-flex [@media(max-height:500px)_and_(orientation:landscape)]:inline-flex"
              >
                <StartLink open={signupsOpen}>
                  {signupsOpen ? t("start") : tClosed("cta")}
                </StartLink>
              </Button>
            </>
          )}
          <Button
            variant="outline"
            size="icon"
            className="lg:hidden"
            aria-label={t("menu")}
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
          </Button>
        </div>
      </div>
      {open && (
        <div className="border-t border-border bg-background px-5 pt-3 pb-5 lg:hidden">
          <nav className="flex flex-col">
            {links.map((l) => (
              <NavLink
                key={l.href}
                href={l.href}
                onClick={() => setOpen(false)}
                className="flex min-h-12 items-center border-b border-border text-[17px] font-semibold"
              >
                {l.label}
              </NavLink>
            ))}
          </nav>
          <LocaleSegment className="mt-4" />
        </div>
      )}
    </header>
  )
}
