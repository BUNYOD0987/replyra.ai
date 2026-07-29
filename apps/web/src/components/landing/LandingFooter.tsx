import { Link } from "@/i18n/routing"
import { useTranslations } from "next-intl"
import ThemeSwitch from "./ThemeSwitch"

const COLS = [
  {
    title: "product",
    items: [
      { key: "industries", href: "/#gallery" },
      { key: "pricing", href: "/#pricing" },
      { key: "faq", href: "/#faq" },
    ],
  },
  {
    title: "company",
    items: [
      { key: "about", href: "/about" },
      { key: "contacts", href: "/contacts" },
      { key: "blog", href: "/blog" },
    ],
  },
  {
    title: "legal",
    items: [
      { key: "privacy", href: "/privacy" },
      { key: "terms", href: "/terms" },
      // Ссылка нужна на видном месте не только людям: проверяющий Meta ищет
      // инструкцию по удалению данных именно в подвале сайта.
      { key: "dataDeletion", href: "/data-deletion" },
    ],
  },
] as const

export default function LandingFooter() {
  const t = useTranslations("footer")
  const nav = useTranslations("footerNav")
  return (
    <footer className="border-t border-[var(--lp-line)] py-14 text-[0.9rem]">
      <div className="mx-auto w-full max-w-[1240px] px-5 md:px-10">
        <div className="grid gap-10 sm:grid-cols-3">
          {COLS.map((col) => (
            <div key={col.title}>
              <div className="text-[0.78rem] font-extrabold uppercase tracking-[0.12em] text-[var(--lp-muted)]">
                {t(col.title)}
              </div>
              <ul className="mt-4 flex flex-col gap-2.5">
                {col.items.map((i) => (
                  <li key={i.key}>
                    <Link
                      href={i.href}
                      className="font-semibold text-[var(--lp-ink)] no-underline transition-opacity duration-300 ease-[var(--lp-ease)] hover:opacity-60"
                    >
                      {nav(i.key)}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="mt-12 flex flex-wrap items-center justify-between gap-4 border-t border-[var(--lp-line)] pt-6 text-[0.85rem] text-[var(--lp-muted)]">
          <span>© 2026 Replyra.AI</span>
          <ThemeSwitch />
          <span>{t("tagline")}</span>
        </div>
      </div>
    </footer>
  )
}
