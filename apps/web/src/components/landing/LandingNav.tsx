"use client"

import LocaleSwitcher from "@/components/layout/LocaleSwitcher"
import { Link } from "@/i18n/routing"
import { Menu, X } from "lucide-react"
import { useTranslations } from "next-intl"
import { useEffect, useState } from "react"
import LandingButton from "./LandingButton"

// TODO: вернуть пункт product вместе с монтированием ProductShots (id="product")
const ITEMS = [
  { key: "industries", href: "/#industries" },
  { key: "pricing", href: "/#pricing" },
  { key: "faq", href: "/#faq" },
] as const

export default function LandingNav() {
  const t = useTranslations("landing.nav")
  const [open, setOpen] = useState(false)

  // Закрыть по Esc — панель перекрывает страницу, из неё нужен выход
  // с клавиатуры.
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open])

  return (
    <div className="pointer-events-none fixed inset-x-0 top-[22px] z-40 flex flex-col items-center gap-2">
      <div
        className="pointer-events-auto flex items-center gap-4 rounded-full border border-white/16 py-2.5 pl-6 pr-3 md:gap-6"
        style={{
          background: "rgba(24,19,14,0.62)",
          backdropFilter: "blur(20px) saturate(150%)",
          boxShadow: "inset 0 1px 0 rgba(255,255,255,0.12), 0 12px 40px -12px rgba(0,0,0,0.35)",
        }}
      >
        <Link
          href="/"
          className="flex items-center gap-2 text-[1.1rem] font-extrabold tracking-tight text-white no-underline"
        >
          <span className="h-2 w-2 rounded-full bg-[var(--lp-accent)]" />
          Replyra
        </Link>
        <nav className="hidden items-center gap-5 text-[0.9rem] font-semibold md:flex">
          {ITEMS.map((i) => (
            <Link
              key={i.key}
              href={i.href}
              className="text-white/90 no-underline transition-colors duration-300 ease-[var(--lp-ease)] hover:text-white"
            >
              {t(i.key)}
            </Link>
          ))}
        </nav>
        <Link
          href="/login"
          className="hidden md:block text-[0.9rem] font-semibold text-white/90 no-underline transition-colors duration-300 ease-[var(--lp-ease)] hover:text-white"
        >
          {t("login")}
        </Link>
        <div className="hidden md:block">
          <LocaleSwitcher />
        </div>
        <LandingButton href="/signup" variant="white" withArrow>
          {t("cta")}
        </LandingButton>
        {/* Ниже md ссылки, вход и переключатель языка прятались вообще без
            замены — цены были недостижимы с телефона, а это первый вопрос при
            сравнении с конкурентом. */}
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls="lp-mobile-menu"
          aria-label={t(open ? "menuClose" : "menuOpen")}
          className="grid size-9 shrink-0 place-items-center rounded-full text-white transition-colors duration-300 hover:bg-white/12 md:hidden"
        >
          {open ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </div>

      {open && (
        <div
          id="lp-mobile-menu"
          className="pointer-events-auto mx-4 w-[calc(100%-2rem)] rounded-3xl border border-white/16 p-5 md:hidden"
          style={{
            background: "rgba(24,19,14,0.86)",
            backdropFilter: "blur(20px) saturate(150%)",
            boxShadow: "inset 0 1px 0 rgba(255,255,255,0.12), 0 12px 40px -12px rgba(0,0,0,0.35)",
          }}
        >
          <nav className="flex flex-col gap-1 text-[1rem] font-semibold">
            {ITEMS.map((i) => (
              <Link
                key={i.key}
                href={i.href}
                onClick={() => setOpen(false)}
                className="rounded-xl px-3 py-2.5 text-white/90 no-underline transition-colors duration-300 hover:bg-white/10 hover:text-white"
              >
                {t(i.key)}
              </Link>
            ))}
            <Link
              href="/login"
              onClick={() => setOpen(false)}
              className="rounded-xl px-3 py-2.5 text-white/90 no-underline transition-colors duration-300 hover:bg-white/10 hover:text-white"
            >
              {t("login")}
            </Link>
          </nav>
          <div className="mt-3 border-t border-white/12 pt-3">
            <LocaleSwitcher />
          </div>
        </div>
      )}
    </div>
  )
}
