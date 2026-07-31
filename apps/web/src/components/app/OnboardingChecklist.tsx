import { ArrowRight, BookOpen, Bot, Check, Plug } from "lucide-react"
import { getTranslations } from "next-intl/server"
import Link from "next/link"

/**
 * Первый экран нового рабочего пространства.
 *
 * До этого новый пользователь попадал на четыре нуля, пустой график во весь
 * экран и бейдж «+0%» — ни одного указания, что делать дальше. Самая дорогая
 * точка воронки была пустой.
 *
 * Шаги идут в том порядке, в котором их нельзя переставить: без агента нечего
 * подключать, без знаний агент отвечает общими словами. Следующий незакрытый
 * шаг подсвечен — остальные ждут своей очереди, но кликабельны: запрещать
 * порядок мы не хотим, хотим подсказать.
 */
export default async function OnboardingChecklist({
  locale,
  setup,
  compact = false,
}: {
  locale: string
  setup: { agents: number; knowledge: number; channels: number }
  /** Диалоги уже идут — тогда это строка-напоминание, а не половина экрана. */
  compact?: boolean
}) {
  const t = await getTranslations("onboarding")

  const steps = [
    {
      done: setup.agents > 0,
      Icon: Bot,
      title: t("s1.title"),
      desc: t("s1.desc"),
      href: `/${locale}/app/agents/new`,
      cta: t("s1.cta"),
    },
    {
      done: setup.knowledge > 0,
      Icon: BookOpen,
      title: t("s2.title"),
      desc: t("s2.desc"),
      href: `/${locale}/app/knowledge`,
      cta: t("s2.cta"),
    },
    {
      done: setup.channels > 0,
      Icon: Plug,
      title: t("s3.title"),
      desc: t("s3.desc"),
      href: `/${locale}/app/integrations`,
      cta: t("s3.cta"),
    },
  ]
  const doneCount = steps.filter((s) => s.done).length
  const nextIndex = steps.findIndex((s) => !s.done)
  const next = nextIndex === -1 ? null : steps[nextIndex]

  // Три карточки в столбик занимали на телефоне ~1200px до первой цифры:
  // владелец открывал панель посмотреть, сколько сегодня написали, и упирался
  // в туториал, который наполовину прошёл. Когда диалоги уже идут, настройка
  // — это напоминание в одну строку, а не первый экран.
  if (compact && next) {
    return (
      <section className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-primary/30 bg-primary/5 px-4 py-2.5">
        <span className="text-sm text-foreground">{t("remaining", { step: next.title })}</span>
        <span className="text-xs tabular-nums text-muted-foreground">
          {t("progress", { done: doneCount, total: steps.length })}
        </span>
        <Link
          href={next.href}
          className="ml-auto inline-flex items-center gap-1.5 rounded text-sm font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
        >
          {next.cta}
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </section>
    )
  }

  return (
    <section className="rounded-2xl border bg-card p-6 shadow-xs">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-foreground">{t("title")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("subtitle")}</p>
        </div>
        <span className="text-sm text-muted-foreground tabular-nums">
          {t("progress", { done: doneCount, total: steps.length })}
        </span>
      </div>

      <ol className="mt-5 grid gap-3 sm:grid-cols-3">
        {steps.map((step, i) => {
          const isNext = i === nextIndex
          return (
            <li
              key={step.href}
              className={`relative flex flex-col rounded-xl border p-4 transition-colors ${
                isNext ? "border-primary/60 bg-primary/5" : "bg-background/40"
              }`}
            >
              <span
                className={`flex h-9 w-9 items-center justify-center rounded-lg ${
                  step.done ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground"
                }`}
              >
                {step.done ? (
                  <Check className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <step.Icon className="h-4 w-4" aria-hidden="true" />
                )}
              </span>
              <p className="mt-3 font-medium text-foreground">
                {i + 1}. {step.title}
              </p>
              <p className="mt-1 flex-1 text-sm text-muted-foreground">{step.desc}</p>
              {step.done ? (
                <span className="mt-3 text-sm font-medium text-primary">{t("done")}</span>
              ) : (
                <Link
                  href={step.href}
                  className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
                >
                  {step.cta}
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              )}
            </li>
          )
        })}
      </ol>
    </section>
  )
}
