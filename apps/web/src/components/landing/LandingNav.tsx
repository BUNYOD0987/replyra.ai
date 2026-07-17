import LocaleSwitcher from "@/components/layout/LocaleSwitcher"
import { Link } from "@/i18n/routing"
import { useTranslations } from "next-intl"
import LandingButton from "./LandingButton"

// TODO: вернуть пункт product вместе с монтированием ProductShots (id="product")
const ITEMS = [
  { key: "industries", href: "/#industries" },
  { key: "pricing", href: "/#pricing" },
  { key: "faq", href: "/#faq" },
] as const

export default function LandingNav() {
  const t = useTranslations("landing.nav")
  return (
    <div className="pointer-events-none fixed inset-x-0 top-[22px] z-40 flex justify-center">
      <div
        className="pointer-events-auto flex items-center gap-6 rounded-full border border-white/16 py-2.5 pl-6 pr-3"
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
      </div>
    </div>
  )
}
