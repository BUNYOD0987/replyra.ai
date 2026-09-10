import Wordmark from "@/components/layout/Wordmark"
import { Button } from "@/components/ui/button"
import { Link } from "@/i18n/routing"
import { TELEGRAM_URL } from "@/lib/contacts"
import { ArrowRight, Check, FileText, Plus } from "lucide-react"
import { getTranslations } from "next-intl/server"
import DemoPicker from "./DemoPicker"
import LandingHeader from "./LandingHeader"
import PricingSection from "./PricingSection"
import StickyCta from "./StickyCta"

/**
 * Лендинг «Мессенджер» (направление C редизайна от 10.09.2026).
 *
 * Первый экран — не метафора, а сам разговор: агент отвечает клиенту на его
 * языке и показывает, по какому документу ответил. Реплики — дословно из базы
 * знаний тестового магазина Barakat, той же, что отвечает в живом демо ниже.
 * Прежний пример утверждал «по воскресеньям работаем», а демо на той же
 * странице — что воскресенье выходной.
 *
 * Реплики клиента и агента намеренно не переводятся: история о том, что
 * клиент пишет по-узбекски, потом переходит на русский, и агент идёт за ним.
 * Переводятся только подписи вокруг.
 */
const CHAT = {
  q1: "Salom! Yakshanba kuni ishlaysizmi?",
  a1: "Ish vaqtimiz dushanbadan shanbagacha 9:00 dan 18:00 gacha. Yakshanba kuni dam olish kuni.",
  q2: "А доставка по Ташкенту сколько?",
  a2: "25 000 сум, 1–2 рабочих дня. От 500 000 сум — бесплатно.",
}

function Bubble({
  side,
  children,
  meta,
  lang,
}: { side: "in" | "out"; children: React.ReactNode; meta?: React.ReactNode; lang?: string }) {
  return side === "in" ? (
    <div className="flex max-w-[78%] flex-col items-end gap-1 self-end">
      <p
        lang={lang}
        className="rounded-[18px_18px_6px_18px] bg-online-soft px-4 py-3 text-[15px] leading-snug lg:text-base"
      >
        {children}
      </p>
      {meta && <span className="font-mono text-[11px] text-muted-foreground">{meta}</span>}
    </div>
  ) : (
    <div className="flex max-w-[84%] flex-col gap-1.5 self-start">
      <p
        lang={lang}
        className="rounded-[18px_18px_18px_6px] border border-border bg-card px-4 py-3 text-[15px] leading-snug lg:text-base"
      >
        {children}
      </p>
      {meta}
    </div>
  )
}

export default async function MessengerLanding() {
  const t = await getTranslations("home")
  const tf = await getTranslations("faq")

  const industries = [
    ["shop", "shopDesc"],
    ["food", "foodDesc"],
    ["clinic", "clinicDesc"],
    ["yours", "yoursDesc"],
  ] as const
  const steps = [
    ["k1", "t1", "d1"],
    ["k2", "t2", "d2"],
    ["k3", "t3", "d3"],
  ] as const
  const faq = Array.from({ length: 6 }, (_, i) => ({
    q: tf(`items.${i + 1}.q`),
    a: tf(`items.${i + 1}.a`),
  }))

  const section = "mx-5 border-t border-border py-16 lg:mx-20 lg:py-[72px]"
  const h2 =
    "text-[32px] leading-[1.05] font-extrabold tracking-[-0.03em] text-balance lg:text-[44px]"

  return (
    <div className="landing-c min-h-screen bg-background pb-32 text-foreground md:pb-0">
      <LandingHeader />

      <main className="mx-auto max-w-[1440px]">
        {/* ── Первый экран ── */}
        <section className="grid items-center gap-10 px-5 pt-10 pb-14 lg:grid-cols-[0.92fr_1.08fr] lg:gap-16 lg:px-20 lg:pt-16 lg:pb-14">
          <div className="flex flex-col gap-6 lg:gap-7">
            <div className="flex items-center gap-2.5 text-sm font-medium">
              <span className="size-2 rounded-full bg-online ring-4 ring-online-soft" />
              <span className="font-mono text-[13px] text-link">21:47</span>
              <span className="text-muted-foreground">{t("hero.kicker")}</span>
            </div>
            <h1 className="text-[40px] leading-[1.02] font-extrabold tracking-[-0.035em] text-balance sm:text-5xl lg:text-[68px] lg:leading-none">
              {t("hero.title")}
            </h1>
            <p className="max-w-[520px] text-[17px] leading-relaxed text-muted-foreground lg:text-[19px]">
              {t("hero.sub")}
            </p>
            {/* На телефоне основное действие живёт в липкой панели внизу — здесь
                оно было бы дублем и отодвигало чат за край первого экрана. */}
            <div className="hidden flex-wrap items-center gap-3 md:flex">
              <Button asChild size="lg">
                <Link href="/signup">
                  {t("hero.ctaStart")}
                  <ArrowRight className="size-[18px]" />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <a href="#demo">{t("hero.ctaDemo")}</a>
              </Button>
            </div>
            <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground">
              {(["trust1", "trust2", "trust3"] as const).map((k) => (
                <li key={k} className="flex items-center gap-1.5">
                  <Check className="size-4 text-online" strokeWidth={2.6} />
                  {t(`hero.${k}`)}
                </li>
              ))}
            </ul>
          </div>

          <div className="overflow-hidden rounded-[22px] border border-border bg-card shadow-[0_30px_60px_-36px_rgba(18,22,19,0.35)]">
            <div className="flex items-center gap-3 border-b border-border px-5 py-4">
              <span className="grid size-10 place-items-center rounded-full bg-brand text-[17px] font-extrabold text-brand-foreground">
                B
              </span>
              <div className="flex flex-1 flex-col">
                <span className="text-[15px] font-bold">Barakat Market</span>
                <span className="text-[13px] text-link">{t("chat.status")}</span>
              </div>
              <span className="hidden font-mono text-xs text-muted-foreground sm:inline">
                {t("chat.speed")}
              </span>
            </div>
            <div className="flex flex-col gap-3.5 bg-background/60 px-4 py-5 lg:px-5 lg:py-6">
              <Bubble side="in" lang="uz" meta="21:47">
                {CHAT.q1}
              </Bubble>
              <Bubble
                side="out"
                lang="uz"
                meta={
                  <span className="font-mono text-[11px] text-muted-foreground">
                    21:47 · {t("chat.metaUz")}
                  </span>
                }
              >
                {CHAT.a1}
              </Bubble>
              <Bubble side="in" lang="ru" meta="21:48">
                {CHAT.q2}
              </Bubble>
              <Bubble
                side="out"
                lang="ru"
                meta={
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-2.5 py-1 text-xs text-muted-foreground">
                      <FileText className="size-3.5" />
                      {t("chat.source")}
                    </span>
                    <span className="font-mono text-[11px] text-muted-foreground">
                      21:48 · {t("chat.metaRu")}
                    </span>
                  </div>
                }
              >
                {CHAT.a2}
              </Bubble>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-5 py-3 text-sm text-muted-foreground">
              <span>{t("chat.foot")}</span>
              <a
                href="#demo"
                className="inline-flex min-h-11 items-center gap-1.5 font-bold text-link hover:underline"
              >
                {t("chat.ask")}
                <ArrowRight className="size-4" />
              </a>
            </div>
          </div>
        </section>

        {/* ── Живое демо ── */}
        <section
          id="demo"
          className={`${section} grid scroll-mt-24 gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16`}
        >
          <div className="flex flex-col gap-4">
            <span className="text-xs font-bold tracking-[0.08em] text-muted-foreground uppercase">
              {t("demo.label")}
            </span>
            <h2 className={h2}>{t("demo.title")}</h2>
            <p className="max-w-[440px] text-[17px] leading-relaxed text-muted-foreground">
              {t("demo.sub")}
            </p>
          </div>
          <DemoPicker />
        </section>

        {/* ── Отрасли ── */}
        <section id="industries" className={`${section} flex scroll-mt-24 flex-col gap-8`}>
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
            <h2 className={`${h2} max-w-[720px]`}>{t("industries.title")}</h2>
            <a
              href="#pricing"
              className="inline-flex min-h-11 items-center gap-1.5 font-bold text-link hover:underline"
            >
              {t("industries.toPricing")}
              <ArrowRight className="size-4" />
            </a>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {industries.map(([title, desc]) => (
              <div
                key={title}
                className="flex flex-col gap-2.5 rounded-[20px] border border-border bg-card p-6"
              >
                <span className="text-lg font-bold tracking-[-0.01em]">
                  {t(`industries.${title}`)}
                </span>
                <p className="text-[15px] leading-relaxed text-muted-foreground">
                  {t(`industries.${desc}`)}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* ── Три шага: настоящая последовательность, отсюда и номера ── */}
        <section
          className={`${section} grid gap-10 lg:grid-cols-[300px_repeat(3,minmax(0,1fr))] lg:gap-12`}
        >
          <h2 className="text-[28px] leading-tight font-extrabold tracking-[-0.025em] lg:text-[32px]">
            {t("steps.title")}
          </h2>
          {steps.map(([k, title, desc]) => (
            <div key={k} className="flex flex-col gap-2.5">
              <span className="font-mono text-[13px] text-link">{t(`steps.${k}`)}</span>
              <span className="text-xl font-bold tracking-[-0.01em]">{t(`steps.${title}`)}</span>
              <p className="text-base leading-relaxed text-muted-foreground">
                {t(`steps.${desc}`)}
              </p>
            </div>
          ))}
        </section>

        {/* ── Тарифы ── */}
        <section id="pricing" className={`${section} flex scroll-mt-24 flex-col gap-7`}>
          <div className="flex flex-col gap-3">
            <span className="text-xs font-bold tracking-[0.08em] text-muted-foreground uppercase">
              {t("pricing.label")}
            </span>
            <h2 className={h2}>{t("pricing.title")}</h2>
          </div>
          <PricingSection />
        </section>

        {/* ── Частые вопросы: <details> работает без скриптов ── */}
        <section
          id="faq"
          className={`${section} grid scroll-mt-24 gap-8 lg:grid-cols-[340px_minmax(0,1fr)] lg:gap-16`}
        >
          <h2 className={h2}>{t("faq.title")}</h2>
          <div className="border-b border-border">
            {faq.map((item) => (
              <details key={item.q} className="group border-t border-border">
                <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-5 py-3 text-lg font-bold [&::-webkit-details-marker]:hidden">
                  {item.q}
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-secondary transition-transform group-open:rotate-45">
                    <Plus className="size-4" />
                  </span>
                </summary>
                <p className="max-w-[720px] pb-5 text-base leading-relaxed text-muted-foreground">
                  {item.a}
                </p>
              </details>
            ))}
          </div>
        </section>

        {/* ── Финал ── */}
        <section className="mx-5 mb-16 grid items-center gap-8 rounded-[28px] border border-border bg-card p-8 lg:mx-20 lg:mb-[72px] lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-12 lg:p-16">
          <div className="flex flex-col gap-3.5">
            <h2 className="text-[34px] leading-[1.02] font-extrabold tracking-[-0.035em] text-balance lg:text-[52px]">
              {t("final.title")}
            </h2>
            <p className="text-[17px] leading-relaxed text-muted-foreground lg:text-lg">
              {t("final.sub")}
            </p>
          </div>
          <div className="flex flex-col gap-2.5">
            <Button asChild size="lg">
              <Link href="/signup">
                {t("final.ctaStart")}
                <ArrowRight className="size-[18px]" />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <a href={TELEGRAM_URL} target="_blank" rel="noopener noreferrer">
                {t("final.ctaTelegram")}
              </a>
            </Button>
          </div>
        </section>
      </main>

      {/* ── Подвал ── */}
      <footer className="border-t border-border">
        <div className="mx-auto grid max-w-[1440px] gap-10 px-5 py-10 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))] lg:px-20 lg:pt-10 lg:pb-12">
          <div className="flex flex-col gap-2.5">
            <Wordmark className="text-xl" />
            <p className="max-w-[320px] text-sm leading-relaxed text-muted-foreground">
              {t("footer.tagline")}
            </p>
          </div>
          <FooterCol
            title={t("footer.product")}
            links={[
              ["#demo", t("nav.demo")],
              ["#industries", t("nav.industries")],
              ["#pricing", t("nav.pricing")],
              ["#faq", t("nav.faq")],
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
          <FooterCol
            title={t("footer.docs")}
            links={[
              ["/terms", t("footer.terms")],
              ["/privacy", t("footer.privacy")],
              ["/data-deletion", t("footer.deletion")],
            ]}
          />
        </div>
      </footer>

      <StickyCta />
    </div>
  )
}

function FooterCol({ title, links }: { title: string; links: [string, string][] }) {
  return (
    <div className="flex flex-col gap-2.5">
      <span className="text-[13px] font-bold text-muted-foreground">{title}</span>
      {links.map(([href, label]) =>
        href.startsWith("http") ? (
          <a
            key={href}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[15px] text-foreground/80 hover:text-foreground"
          >
            {label}
          </a>
        ) : href.startsWith("#") ? (
          <a
            key={href}
            href={href}
            className="text-[15px] text-foreground/80 hover:text-foreground"
          >
            {label}
          </a>
        ) : (
          <Link
            key={href}
            href={href}
            className="text-[15px] text-foreground/80 hover:text-foreground"
          >
            {label}
          </Link>
        ),
      )}
    </div>
  )
}
