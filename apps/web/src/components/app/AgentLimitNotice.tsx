import { Link } from "@/i18n/routing"
import type { AgentLimit } from "@/lib/agent-limit"
import { ArrowRight } from "lucide-react"
import { useTranslations } from "next-intl"

/**
 * Лимит агентов исчерпан: какой тариф даёт больше и куда идти.
 *
 * Одна карточка на три места — список агентов, шторка «Новый агент» и
 * страница /app/agents/new, — чтобы человек узнавал об ограничении до того,
 * как заполнит форму, а не ошибкой после отправки. Без "use client": рендерится
 * и на сервере (страница), и внутри клиентских компонентов.
 *
 * `explain` — там, где человек пришёл создавать агента: вместо примера
 * («агент для оптовиков») прямо говорим, сколько агентов на его тарифе.
 */
export default function AgentLimitNotice({
  limit,
  upsellPlan,
  explain = false,
}: Pick<AgentLimit, "limit" | "upsellPlan"> & { explain?: boolean }) {
  const t = useTranslations("agents")
  return (
    <div className="flex flex-col gap-2 rounded-[20px] border-[1.5px] border-dashed border-input p-5 sm:p-6">
      {upsellPlan && (
        <h3 className="text-[17px] font-extrabold">{t("upsellTitle", { plan: upsellPlan })}</h3>
      )}
      <p className="text-[15px] leading-normal text-foreground/75">
        {explain || !upsellPlan ? t("errors.agentLimit", { limit }) : t("upsellDesc")}
      </p>
      <Link
        href="/app/billing"
        className="mt-1 inline-flex min-h-11 items-center gap-1.5 self-start text-[15px] font-bold text-link hover:underline"
      >
        {t("upsellCta")}
        <ArrowRight className="size-4" aria-hidden />
      </Link>
    </div>
  )
}
