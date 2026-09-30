import Wordmark from "@/components/layout/Wordmark"
import { Link } from "@/i18n/routing"
import { TELEGRAM_URL } from "@/lib/contacts"
import { useTranslations } from "next-intl"
import ThemeSwitch from "../ThemeSwitch"
import BackToTop, { GiantWordmark } from "./BackToTop"

/**
 * Подвал сайта — один на главной и на вторичных страницах (О нас, Контакты,
 * блог, документы). Раньше у них был свой подвал в другой палитре, и переход
 * с главной на «Оферту» выглядел как уход на чужой сайт.
 *
 * `home` — ссылки на секции главной работают якорем без перехода; с других
 * страниц они ведут на главную с тем же якорем.
 */
export default function SiteFooter({ home = false }: { home?: boolean }) {
  const t = useTranslations("home")
  const anchor = (id: string) => (home ? `#${id}` : `/#${id}`)
  return (
    <footer className="border-t border-border">
      {/* Огромное имя, обрезанное снизу (footer.design): декор, клик мышью
          везёт наверх. Размер от ширины окна, высота обёртки 0.6em: низ букв
          уходит под колонки ссылок. */}
      <div className="mx-auto max-w-[1440px] overflow-hidden px-5 pt-6 [font-size:27vw] lg:px-20 lg:pt-8 lg:[font-size:17.5vw]">
        <GiantWordmark
          label={t("cursor.top")}
          className="block h-[0.6em] w-full cursor-pointer text-left leading-none font-extrabold tracking-[-0.06em] text-foreground/[0.09] transition-colors duration-500 select-none hover:text-foreground/[0.16]"
        />
      </div>
      <div className="mx-auto grid max-w-[1440px] grid-cols-2 gap-x-6 gap-y-10 border-t border-border px-5 py-10 lg:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))] lg:px-20 lg:pt-10 lg:pb-12">
        <div className="col-span-2 flex flex-col gap-2.5 lg:col-span-1">
          <Wordmark className="text-xl" />
          <p className="max-w-[320px] text-sm leading-relaxed text-muted-foreground">
            {t("footer.tagline")}
          </p>
        </div>
        <FooterCol
          title={t("footer.product")}
          links={[
            [anchor("demo"), t("nav.demo")],
            [anchor("industries"), t("nav.industries")],
            [anchor("pricing"), t("nav.pricing")],
            [anchor("faq"), t("nav.faq")],
          ]}
        />
        <FooterCol
          title={t("footer.company")}
          links={[
            ["/about", t("footer.about")],
            ["/contacts", t("footer.contacts")],
            ["/blog", t("footer.blog")],
            [TELEGRAM_URL, "Telegram"],
          ]}
        />
        {/* «Удаление данных» — на видном месте не только для людей: проверяющий
            Meta ищет инструкцию по удалению именно в подвале сайта. */}
        <FooterCol
          title={t("footer.docs")}
          links={[
            ["/terms", t("footer.terms")],
            ["/privacy", t("footer.privacy")],
            ["/data-deletion", t("footer.deletion")],
          ]}
        />
      </div>
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 border-t border-border px-5 py-5 text-[13px] text-muted-foreground lg:px-20">
        <span>© 2026 Replyra.AI</span>
        <div className="flex flex-wrap items-center gap-4">
          <BackToTop label={t("cursor.top")} />
          {/* Главная всегда тёмная — переключатель там ничего бы не менял. */}
          {!home && <ThemeSwitch />}
        </div>
      </div>
    </footer>
  )
}

// До lg ссылка — полоса 44 px под палец (была 23 px), промежутки между
// ссылками даёт сама высота; на десктопе — прежняя плотная колонка.
function FooterCol({ title, links }: { title: string; links: [string, string][] }) {
  const cls =
    "inline-flex min-h-11 w-fit min-w-11 items-center text-[15px] text-foreground/80 hover:text-foreground lg:min-h-0 lg:min-w-0"
  return (
    <div className="flex flex-col lg:gap-2.5">
      <span className="text-[13px] font-bold text-muted-foreground">{title}</span>
      {links.map(([href, label]) =>
        href.startsWith("http") ? (
          <a key={href} href={href} target="_blank" rel="noopener noreferrer" className={cls}>
            {label}
          </a>
        ) : href.startsWith("#") ? (
          <a key={href} href={href} className={cls}>
            {label}
          </a>
        ) : (
          <Link key={href} href={href} className={cls}>
            {label}
          </Link>
        ),
      )}
    </div>
  )
}
