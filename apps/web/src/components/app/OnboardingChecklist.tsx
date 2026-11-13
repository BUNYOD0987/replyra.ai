import ChatBubble from "@/components/chat/ChatBubble"
import { Button } from "@/components/ui/button"
import { Link } from "@/i18n/routing"
import { cn } from "@/lib/utils"
import { ArrowRight, Check } from "lucide-react"
import { getTranslations } from "next-intl/server"

/**
 * Первый экран нового рабочего пространства.
 *
 * До этого новый пользователь попадал на четыре нуля, пустой график во весь
 * экран и бейдж «+0%» — ни одного указания, что делать дальше. Самая дорогая
 * точка воронки была пустой.
 *
 * Шаги идут к ответу по своему прайсу, и только потом к Telegram: без агента
 * нечего проверять, без знаний проверка отвечает «уточню у коллеги». Аккаунт
 * уже создан — он отмечен сразу, чтобы шкала не начиналась с нуля. Следующий
 * незакрытый шаг — чёрная кнопка, остальные контурные.
 */
export default async function OnboardingChecklist({
  setup,
  tried = false,
  agentId = null,
  compact = false,
}: {
  setup: { agents: number; knowledge: number; channels: number }
  /** В песочнице или в канале уже был хотя бы один диалог. */
  tried?: boolean
  /** Куда вести «спросите свою цену». Нет агента — на его создание. */
  agentId?: string | null
  /** Диалоги уже идут — тогда это строка-напоминание, а не половина экрана. */
  compact?: boolean
}) {
  const t = await getTranslations("onboarding")

  const askHref = agentId
    ? `/app/agents/${agentId}/playground?ask=1&from=onboarding`
    : "/app/agents/new?from=onboarding"
  const steps = [
    { done: true, key: "s0", href: "/app/dashboard" },
    { done: setup.agents > 0, key: "s1", href: "/app/agents/new?from=onboarding" },
    { done: setup.knowledge > 0, key: "s2", href: "/app/knowledge?from=onboarding" },
    { done: tried, key: "s4", href: askHref },
    { done: setup.channels > 0, key: "s3", href: "/app/integrations?from=onboarding" },
  ] as const
  const doneCount = steps.filter((s) => s.done).length
  const nextIndex = steps.findIndex((s) => !s.done)
  const next = nextIndex === -1 ? null : steps[nextIndex]

  // Три шага в столбик занимали на телефоне пол-экрана до первой цифры:
  // владелец открывал панель посмотреть, сколько сегодня написали, и упирался
  // в туториал, который наполовину прошёл. Когда диалоги уже идут, настройка
  // — это напоминание в одну строку, а не первый экран.
  if (compact && next) {
    return (
      <section className="mb-5 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border bg-card px-4 py-3">
        <span className="text-sm font-semibold text-foreground">
          {t("remaining", { step: t(`${next.key}.title`) })}
        </span>
        <span className="font-mono text-xs text-muted-foreground tabular-nums">
          {t("progress", { done: doneCount, total: steps.length })}
        </span>
        <Button asChild variant="link" className="ml-auto h-auto px-0">
          <Link href={next.href}>
            {t(`${next.key}.cta`)}
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        </Button>
      </section>
    )
  }

  return (
    <section className="rounded-[20px] border bg-card px-5 pt-6 pb-1.5 sm:px-7">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-xl font-extrabold tracking-[-0.02em] sm:text-[22px]">{t("title")}</h2>
        <span className="font-mono text-[13px] text-muted-foreground tabular-nums">
          {t("progress", { done: doneCount, total: steps.length })}
        </span>
      </div>
      {/* Сколько это займёт и что бросить на середине не страшно: без этой
          строки пять шагов читаются как «на вечер». */}
      <p className="pt-1 pb-3 text-sm leading-normal text-muted-foreground">{t("time")}</p>

      <ol>
        {steps.map((step, i) => {
          const isNext = i === nextIndex
          return (
            <li
              key={step.key}
              className="grid grid-cols-[40px_minmax(0,1fr)] items-center gap-x-4 gap-y-3 border-t py-5 sm:grid-cols-[44px_minmax(0,1fr)_auto]"
            >
              <span
                className={cn(
                  "grid size-10 place-items-center rounded-full font-mono text-[15px]",
                  step.done
                    ? "bg-online-soft text-link"
                    : isNext
                      ? "bg-primary text-primary-foreground"
                      : "bg-secondary text-muted-foreground",
                )}
              >
                {step.done ? <Check className="size-[18px]" aria-label={t("done")} /> : i + 1}
              </span>
              <div className="flex min-w-0 flex-col gap-1">
                <span className="text-[17px] font-bold sm:text-lg">{t(`${step.key}.title`)}</span>
                <span className="text-[15px] leading-normal text-foreground/75">
                  {t(`${step.key}.desc`)}
                </span>
              </div>
              <div className="col-start-2 sm:col-start-auto">
                {step.done ? (
                  <span className="inline-flex h-11 items-center gap-1.5 rounded-full bg-online-soft px-5 text-[15px] font-bold text-link">
                    <Check className="size-4" aria-hidden />
                    {t("done")}
                  </span>
                ) : (
                  <Button asChild variant={isNext ? "default" : "outline"}>
                    <Link href={step.href}>
                      {t(`${step.key}.cta`)}
                      {isNext && <ArrowRight className="size-[17px]" aria-hidden />}
                    </Link>
                  </Button>
                )}
              </div>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

/**
 * «Как это будет выглядеть» — рядом с шагами, пока агент не запущен.
 * Пустой кабинет не показывает, ради чего всё это; живой пример ответа по
 * прайсу показывает. Вопрос по-узбекски — так пишет большинство клиентов.
 */
export async function OnboardingPreview() {
  const t = await getTranslations("onboarding.preview")
  return (
    <section className="flex flex-col gap-3.5 rounded-[20px] border bg-card p-5">
      <span className="text-xs font-bold tracking-[0.08em] text-muted-foreground uppercase">
        {t("label")}
      </span>
      <div className="flex flex-col gap-2.5 rounded-2xl bg-background p-4">
        <ChatBubble from="customer" lang="uz" size="sm">
          Sizda eng arzon koʻylak qancha turadi?
        </ChatBubble>
        <ChatBubble from="agent" lang="uz" size="sm" meta={t("source")}>
          Bizda eng arzon koʻylak 149 000 soʻm turadi. Xush kelibsiz!
        </ChatBubble>
      </div>
      <p className="text-sm leading-normal text-foreground/75">{t("note")}</p>
    </section>
  )
}
