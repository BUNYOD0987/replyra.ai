"use client"

import Wordmark from "@/components/layout/Wordmark"
import { Button } from "@/components/ui/button"
import { Link } from "@/i18n/routing"
import { Menu, X } from "lucide-react"
import { useTranslations } from "next-intl"
import { useEffect, useId, useRef, useState } from "react"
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
 * Меню на телефоне — панель поверх страницы, а не в потоке: закрывается по
 * Esc (фокус возвращается на кнопку), касанию вне шапки и прокрутке. Раньше
 * закрыть можно было только крестиком, и при прокрутке липкая шапка с меню
 * оставалась поверх 48% экрана (91% у телефона набок).
 *
 * signupsOpen — от сервера (lib/signups.ts): пока регистрация закрыта, кнопка
 * ведёт в Telegram и называется иначе (см. StartLink).
 */
// Сколько можно прокрутить с открытым меню, пока оно не закроется: инерция
// касания, открывшего меню, не должна тут же его закрыть.
const SCROLL_CLOSE_PX = 16

export default function LandingHeader({
  home = false,
  signupsOpen,
}: { home?: boolean; signupsOpen: boolean }) {
  const t = useTranslations("home.nav")
  const tClosed = useTranslations("home.closed")
  const [open, setOpen] = useState(false)
  const authed = useAuthed()
  const panelId = useId()
  const headerRef = useRef<HTMLElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const close = () => setOpen(false)
    const startY = window.scrollY
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return
      close()
      buttonRef.current?.focus()
    }
    const onPointer = (e: PointerEvent) => {
      if (!headerRef.current?.contains(e.target as Node)) close()
    }
    const onScroll = () => {
      if (Math.abs(window.scrollY - startY) > SCROLL_CLOSE_PX) close()
    }
    document.addEventListener("keydown", onKey)
    document.addEventListener("pointerdown", onPointer)
    window.addEventListener("scroll", onScroll, { passive: true })
    return () => {
      document.removeEventListener("keydown", onKey)
      document.removeEventListener("pointerdown", onPointer)
      window.removeEventListener("scroll", onScroll)
    }
  }, [open])

  const links = [
    { id: "demo", label: t("demo") },
    { id: "industries", label: t("industries") },
    { id: "pricing", label: t("pricing") },
    { id: "faq", label: t("faq") },
  ].map((l) => ({ href: home ? `#${l.id}` : `/#${l.id}`, label: l.label }))
  const NavLink = home ? "a" : Link

  return (
    <header
      ref={headerRef}
      className="sticky top-0 z-40 border-b border-border bg-background/90 backdrop-blur-md"
    >
      <div className="mx-auto flex h-[68px] max-w-[1440px] items-center gap-6 px-5 lg:h-[76px] lg:gap-10 lg:px-20">
        <Link href="/" className="inline-flex min-h-11 items-center text-[19px] lg:text-xl">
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
            ref={buttonRef}
            variant="outline"
            size="icon"
            className="lg:hidden"
            aria-label={t("menu")}
            aria-expanded={open}
            aria-controls={open ? panelId : undefined}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
          </Button>
        </div>
      </div>
      {open && (
        <div
          id={panelId}
          className="absolute inset-x-0 top-full max-h-[calc(100dvh-68px)] overflow-y-auto overscroll-contain border-y border-border bg-background px-5 pt-3 pb-5 shadow-[0_24px_48px_-24px_rgba(0,0,0,0.5)] lg:hidden"
        >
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
