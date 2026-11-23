import { Button } from "@/components/ui/button"
import { SlideArrow } from "@/components/ui/slide-arrow"
import { Link } from "@/i18n/routing"
import { TELEGRAM_URL } from "@/lib/contacts"
import { splitLead } from "@/lib/landing-motion"
import { signupsOpen } from "@/lib/signups"
import { ArrowRight, Check, Plus } from "lucide-react"
import { getTranslations } from "next-intl/server"
import CursorLabel from "./CursorLabel"
import DemoFlow from "./DemoFlow"
import DemoPicker from "./DemoPicker"
import DitherNight from "./DitherNight"
import IndustryTiles from "./IndustryTiles"
import LandingHeader from "./LandingHeader"
import LiveHeroChat, { type HeroTurn } from "./LiveHeroChat"
import PricingSection from "./PricingSection"
import SiteFooter from "./SiteFooter"
import StartLink from "./StartLink"
import { ChannelScreen, CreateAgentScreen, KnowledgeScreen, StepHeading } from "./StepScreens"
import StepsRail from "./StepsRail"
import StickyCta from "./StickyCta"
import TashkentClock from "./TashkentClock"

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

// Имена и строка — как в демо-базе (scripts/seed-demo.ts): карточка
// «откуда ответ» показывает настоящий фрагмент прайса, а не пересказ.
const SOURCES = { faq: "FAQ — Barakat.md", price: "Narxlar — Barakat.pdf" }
const PRICE_LINE =
  "Доставка по Ташкенту: 25 000 сум, 1–2 рабочих дня. При заказе от 500 000 сум — доставка бесплатная."

export default async function MessengerLanding() {
  const t = await getTranslations("home")
  const tf = await getTranslations("faq")
  // Регистрация закрыта (SIGNUPS_CLOSED на API) — все «Начать» ведут в Telegram.
  const open = await signupsOpen()

  const steps = [
    ["k1", "t1", "d1"],
    ["k2", "t2", "d2"],
    ["k3", "t3", "d3"],
  ] as const
  const faq = Array.from({ length: 6 }, (_, i) => ({
    q: tf(`items.${i + 1}.q`),
    a: tf(`items.${i + 1}.a`),
  }))

  const [lead, punch] = splitLead(t("hero.title"))
  const [finalLead, finalPunch] = splitLead(t("final.title"))
  const turns: HeroTurn[] = [
    { from: "customer", lang: "uz", text: CHAT.q1, time: "21:47" },
    {
      from: "agent",
      lang: "uz",
      text: CHAT.a1,
      time: "21:47",
      meta: t("chat.metaUz"),
      searching: t("chat.searching", { source: SOURCES.faq }),
    },
    { from: "customer", lang: "ru", text: CHAT.q2, time: "21:48" },
    {
      from: "agent",
      lang: "ru",
      text: CHAT.a2,
      time: "21:48",
      meta: t("chat.metaRu"),
      searching: t("chat.searching", { source: SOURCES.price }),
    },
  ]

  const section = "mx-5 border-t border-border py-16 lg:mx-20 lg:py-[72px]"
  const heroCta = "@max-[33rem]:h-12 @max-[33rem]:px-5 @max-[33rem]:text-base"
  const h2 =
    "text-[32px] leading-[1.05] font-extrabold tracking-[-0.03em] text-balance lg:text-[44px]"

  return (
    // Главная всегда тёмная: .dark включает тёмные токены только здесь,
    // кабинет и остальные страницы — по теме устройства (globals.css).
    // pb-32 — место под липкую «Начать бесплатно» (StickyCta): снимается при
    // тех же условиях, при которых прячется панель.
    <div className="landing-night dark relative isolate min-h-screen bg-background pb-32 text-foreground sm:pb-0 [@media(max-height:500px)_and_(orientation:landscape)]:pb-0">
      {/* Greenflare за шапкой и первым экраном — во всю ширину окна, а не
          в пределах max-w main. */}
      <div
        aria-hidden
        className="landing-flare pointer-events-none absolute inset-x-0 top-0 -z-10 h-[1180px] lg:h-[960px]"
      />
      <LandingHeader home signupsOpen={open} />

      <main className="mx-auto max-w-[1440px]">
        {/* ── Первый экран ── */}
        {/* Области сетки: на телефоне «доверие» уходит под чат, иначе из
            переписки над липкой кнопкой был виден один пузырь.
            data-askbar-hide: строка вопроса (AskBar) появляется только после
            первого экрана — на ноутбуках она закрывала его нижний край.
            Чат выше текста, и сетка раздаёт разницу обеим строкам — текст
            опускается к низу чата. В низком окне ноутбука (1280×720, окно
            браузера 1366×657) и в узкой колонке до xl (1024×768) кнопки так
            уходили за край, поэтому там первая строка — ровно по тексту, а в
            низком окне ещё и отступ сверху с заголовком меньше. */}
        <section
          data-askbar-hide
          className="grid grid-cols-1 gap-y-7 overflow-x-clip px-5 pt-7 pb-12 [grid-template-areas:'copy'_'chat'_'trust'] lg:grid-cols-[0.92fr_1.08fr] lg:gap-x-16 lg:px-20 lg:pt-16 lg:pb-14 lg:[grid-template-areas:'copy_chat'_'trust_chat'] lg:max-xl:grid-rows-[auto_1fr] lg:[@media(max-height:740px)]:grid-rows-[auto_1fr] lg:[@media(max-height:740px)]:pt-10"
        >
          <div className="@container flex flex-col gap-5 [grid-area:copy] lg:gap-7 lg:self-end">
            <div className="flex items-center gap-2.5 text-sm font-medium">
              <span className="size-2 rounded-full bg-online ring-4 ring-online-soft" />
              <span className="font-mono text-[13px] text-link">21:47</span>
              <span className="text-muted-foreground">{t("hero.kicker")}</span>
            </div>
            {/* Два тона, как у 21st.dev и Rachel How: завязка приглушена,
                ударная часть — в полный цвет. В узкой колонке (1024) 68 px
                давали пять строк, и кнопки уходили под край окна. */}
            <h1 className="text-[40px] leading-[1.02] font-extrabold tracking-[-0.035em] text-balance sm:text-5xl lg:text-[68px] lg:leading-none lg:[@media(max-height:740px)]:text-[56px] lg:@max-[26rem]:text-[52px]">
              {lead && <span className="text-muted-foreground">{lead}</span>} {punch}
            </h1>
            <p className="max-w-[520px] text-base leading-relaxed text-muted-foreground sm:text-[17px] lg:text-[19px]">
              {t("hero.sub")}
            </p>
            {/* До md основное действие — в липкой панели внизу или в шапке:
                здесь оно было бы дублем и отодвигало чат за край первого экрана.
                Крупные кнопки /ru и /uz — ≈520 px в ряд, а колонка текста на
                1280 — 486 px: вторая переносилась и уходила за нижний край окна
                1280×720. В колонке уже 33rem кнопки компактнее (@container). */}
            <div className="hidden flex-wrap items-center gap-3 md:flex">
              <Button asChild size="lg" className={heroCta}>
                <StartLink open={open} className="group/cta">
                  {open ? t("hero.ctaStart") : t("closed.cta")}
                  <SlideArrow />
                </StartLink>
              </Button>
              <Button asChild size="lg" variant="outline" className={heroCta}>
                <a href="#demo">{t("hero.ctaDemo")}</a>
              </Button>
            </div>
          </div>

          <div className="relative isolate [grid-area:chat]">
            <DitherNight className="pointer-events-none absolute -inset-y-10 inset-x-0 -z-10 lg:-inset-x-14" />
            <div
              data-cursor={t("cursor.ask")}
              className="relative overflow-hidden rounded-[22px] border border-border bg-card shadow-[0_30px_60px_-36px_rgba(18,22,19,0.35)]"
            >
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
              <LiveHeroChat
                turns={turns}
                fragment={{
                  source: SOURCES.price,
                  text: PRICE_LINE,
                  label: t("chat.fragment"),
                  lang: "ru",
                }}
              />
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-5 py-3 text-sm text-muted-foreground">
                <span>{t("chat.foot")}</span>
                {/* Ссылка растянута на всю карточку: клик по переписке ведёт в
                    демо, где агенту можно задать вопрос самому. */}
                <a
                  href="#demo"
                  className="inline-flex min-h-11 items-center gap-1.5 font-bold text-link after:absolute after:inset-0 after:content-[''] hover:underline"
                >
                  {t("chat.ask")}
                  <ArrowRight className="size-4" />
                </a>
              </div>
            </div>
          </div>

          <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground [grid-area:trust] lg:self-start">
            {(["trust1", "trust2", "trust3"] as const).map((k) => (
              <li key={k} className="flex items-center gap-1.5">
                <Check className="size-4 text-online" strokeWidth={2.6} />
                {t(`hero.${k}`)}
              </li>
            ))}
          </ul>
        </section>

        {/* ── Живое демо ── */}
        {/* Слева заголовок и путь вопроса, справа само демо; на телефоне
            схема уходит под ответ, чтобы вопросы были сразу под заголовком. */}
        <section
          id="demo"
          className={`${section} demo grid scroll-mt-24 gap-x-16 gap-y-10 [grid-template-areas:'head'_'picker'_'flow'] lg:grid-cols-[0.8fr_1.2fr] lg:[grid-template-areas:'head_picker'_'flow_picker']`}
        >
          <div className="flex flex-col gap-4 [grid-area:head]">
            <span className="text-xs font-bold tracking-[0.08em] text-muted-foreground uppercase">
              {t("demo.label")}
            </span>
            <h2 className={h2}>{t("demo.title")}</h2>
            <p className="max-w-[440px] text-[17px] leading-relaxed text-muted-foreground">
              {t("demo.sub")}
            </p>
          </div>
          <div className="min-w-0 [grid-area:picker]">
            <DemoPicker />
          </div>
          <div className="[grid-area:flow] lg:self-start">
            <DemoFlow />
          </div>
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
          <IndustryTiles />
        </section>

        {/* ── Три шага: слева закреплённый список, справа мини-экраны
            кабинета; StepsRail подсвечивает пункт, чей экран на виду. На
            телефоне подпись шага стоит над своим экраном. ── */}
        <section
          className={`${section} steps grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-16`}
        >
          <StepsRail>
            <div className="hidden flex-col gap-8 self-start lg:sticky lg:top-28 lg:flex">
              <h2 className={h2}>{t("steps.title")}</h2>
              <ol className="flex flex-col gap-6">
                {steps.map(([k, title, desc], i) => (
                  <li key={k}>
                    <StepHeading
                      n={i + 1}
                      kicker={t(`steps.${k}`)}
                      title={t(`steps.${title}`)}
                      desc={t(`steps.${desc}`)}
                    />
                  </li>
                ))}
              </ol>
            </div>
            <h2 className={`${h2} lg:hidden`}>{t("steps.title")}</h2>
            <div className="flex min-w-0 flex-col gap-8 lg:gap-6">
              {steps.map(([k, title, desc], i) => (
                <div key={k} data-step={i + 1} className="flex flex-col gap-4">
                  <StepHeading
                    n={i + 1}
                    kicker={t(`steps.${k}`)}
                    title={t(`steps.${title}`)}
                    desc={t(`steps.${desc}`)}
                    className="lg:hidden"
                    rail={false}
                  />
                  <div aria-hidden>
                    {i === 0 && <CreateAgentScreen />}
                    {i === 1 && <KnowledgeScreen />}
                    {i === 2 && <ChannelScreen />}
                  </div>
                </div>
              ))}
            </div>
          </StepsRail>
        </section>

        {/* ── Тарифы ── */}
        <section
          id="pricing"
          data-askbar-hide
          className={`${section} flex scroll-mt-24 flex-col gap-7`}
        >
          <div className="flex flex-col gap-3">
            <span className="text-xs font-bold tracking-[0.08em] text-muted-foreground uppercase">
              {t("pricing.label")}
            </span>
            <h2 className={h2}>{t("pricing.title")}</h2>
          </div>
          <PricingSection signupsOpen={open} />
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

        {/* ── Финал — слайд (deck.gallery): одна фраза во всю ширину, второе
            свечение Greenflare снизу и настоящее время Ташкента: «21:47»
            наверху — постановка, здесь — сейчас. ── */}
        <section
          data-askbar-hide
          className="relative isolate overflow-hidden px-5 pt-24 pb-28 lg:px-20 lg:pt-36 lg:pb-40"
        >
          <div
            aria-hidden
            className="landing-flare-end pointer-events-none absolute inset-0 -z-10"
          />
          <div className="flex flex-col gap-8 lg:gap-10">
            <div className="flex items-center gap-2.5 text-sm font-medium">
              <span className="size-2 rounded-full bg-online ring-4 ring-online-soft" />
              <TashkentClock />
              <span className="text-muted-foreground">{t("final.now")}</span>
            </div>
            {/* Каждая фраза со своей строки: на телефоне «Агент» прилипал к
                концу первой фразы и рвал смысл. Кегль до sm — от ширины окна:
                при 52 px «navbatchilikda.» (≈346 px) не влезало в колонку
                320 px на экране 360 и срезалось краем. */}
            <h2 className="text-[clamp(40px,13vw,52px)] leading-[0.94] font-extrabold tracking-[-0.045em] text-balance sm:text-[72px] lg:text-[112px]">
              {finalLead && <span className="block text-muted-foreground">{finalLead}</span>}
              {finalPunch}
            </h2>
            <p className="max-w-[560px] text-[17px] leading-relaxed text-muted-foreground lg:text-xl">
              {open ? t("final.sub") : t("closed.finalSub")}
            </p>
            <div className="flex flex-wrap items-center gap-3">
              {/* На телефоне «Начать бесплатно» уже в липкой панели внизу —
                  здесь была бы вторая такая же кнопка вплотную к ней. С sm
                  панели нет (см. StickyCta), и финалу нужна своя кнопка.
                  Пока регистрация закрыта, она вела бы туда же, куда
                  «Написать в Telegram», — остаётся одна, главная. */}
              {open && (
                <Button asChild size="lg" className="hidden sm:inline-flex">
                  <Link href="/signup" className="group/cta">
                    {t("final.ctaStart")}
                    <SlideArrow />
                  </Link>
                </Button>
              )}
              <Button asChild size="lg" variant={open ? "outline" : "default"}>
                <a href={TELEGRAM_URL} target="_blank" rel="noopener noreferrer">
                  {t("final.ctaTelegram")}
                </a>
              </Button>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter home />

      <StickyCta signupsOpen={open} />
      <CursorLabel />
    </div>
  )
}
