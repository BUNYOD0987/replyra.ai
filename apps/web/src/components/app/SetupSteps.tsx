import SetupChannelWatch from "@/components/app/SetupChannelWatch"
import { Button } from "@/components/ui/button"
import { Link } from "@/i18n/routing"
import { getSetupState } from "@/lib/cabinet-data"
import { SETUP_STEPS, type SetupStepKey, setupPlan } from "@/lib/setup-steps"
import { cn } from "@/lib/utils"
import { ArrowRight, Check } from "lucide-react"
import { getTranslations } from "next-intl/server"

/**
 * Полоска шагов мастера первого запуска: агент → прайс → проверка → канал.
 *
 * Страницы запуска раньше были связаны только чек-листом на панели: создал
 * агента, загрузил прайс — и человек не видел, сколько ещё осталось и что
 * шаг можно отложить. Полоска показывает это на каждой странице пути.
 * «Прогресс сохраняется» — буквально: отметки берутся из того, что уже есть
 * в кабинете, поэтому вернуться можно в любой день и с любого устройства.
 */
export default async function SetupSteps({ current }: { current: SetupStepKey }) {
  const [t, state] = await Promise.all([getTranslations("onboarding.wizard"), getSetupState()])
  const plan = setupPlan(state, current)
  const currentDone = plan.done[current]
  const actionLabel = plan.nextKey
    ? currentDone
      ? t("next")
      : t("skip")
    : currentDone
      ? t("finish")
      : t("later")

  return (
    <nav aria-label={t("label")} className="mb-6 rounded-[20px] border bg-card px-4 py-3.5 sm:px-5">
      {/* Канал подключают прямо на этой странице — полоска обязана это заметить. */}
      {current === "channel" && !currentDone && <SetupChannelWatch />}
      <ol className="flex items-center">
        {SETUP_STEPS.map((key, i) => {
          const isCurrent = key === current
          const isDone = plan.done[key]
          const target = isCurrent ? null : plan.href[key]
          const body = (
            <>
              <span
                className={cn(
                  "grid size-8 shrink-0 place-items-center rounded-full font-mono text-[13px]",
                  isDone
                    ? "bg-online-soft text-link"
                    : isCurrent
                      ? "bg-primary text-primary-foreground"
                      : "bg-secondary text-muted-foreground",
                  // Сделанный шаг, на котором стоим, — обводка, иначе не видно, где мы.
                  isDone && isCurrent && "ring-2 ring-link/50",
                )}
              >
                {isDone ? <Check className="size-4" aria-hidden /> : i + 1}
              </span>
              {/* На телефоне подпись — только у текущего шага: четыре слова в
                  ряд на 390 px не помещаются. */}
              <span
                className={cn(
                  "text-sm font-bold whitespace-nowrap",
                  isCurrent ? "text-foreground" : "hidden text-foreground/65 sm:inline",
                )}
              >
                {t(`steps.${key}`)}
              </span>
              {isDone && <span className="sr-only">— {t("stepDone")}</span>}
            </>
          )
          return (
            <li
              key={key}
              aria-current={isCurrent ? "step" : undefined}
              className={cn("flex items-center", i < SETUP_STEPS.length - 1 && "min-w-0 flex-1")}
            >
              {target ? (
                <Link
                  href={target}
                  className="flex items-center gap-2 rounded-full transition-opacity hover:opacity-75"
                >
                  {body}
                </Link>
              ) : (
                <span className="flex items-center gap-2">{body}</span>
              )}
              {i < SETUP_STEPS.length - 1 && (
                <span
                  aria-hidden
                  className={cn(
                    "mx-2 h-px min-w-3 flex-1 sm:mx-3",
                    isDone ? "bg-link/45" : "bg-border",
                  )}
                />
              )}
            </li>
          )
        })}
      </ol>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <p className="text-[13px] leading-normal text-muted-foreground">
          {plan.allDone
            ? t("captionDone")
            : t("caption", { n: plan.index + 1, total: SETUP_STEPS.length })}
        </p>
        <Button
          asChild
          size="sm"
          variant={currentDone ? "default" : "ghost"}
          className="-mr-1.5 ml-auto"
        >
          <Link href={plan.nextHref}>
            {actionLabel}
            <ArrowRight aria-hidden />
          </Link>
        </Button>
      </div>
    </nav>
  )
}
