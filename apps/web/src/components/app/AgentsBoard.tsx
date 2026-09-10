"use client"

import AgentCard from "@/components/app/AgentCard"
import Playground from "@/components/app/Playground"
import { Link } from "@/i18n/routing"
import type { Agent } from "@replyra/db/schema"
import { ArrowRight } from "lucide-react"
import { useTranslations } from "next-intl"
import { useRef, useState } from "react"

/**
 * Агенты слева, тест выбранного — справа. На телефоне тест под списком, и
 * «Проверить» докручивает до него.
 */
export default function AgentsBoard({
  agents,
  upsellPlan,
}: {
  agents: Agent[]
  /** Название тарифа, на котором можно больше агентов, — когда лимит исчерпан. */
  upsellPlan: string | null
}) {
  const t = useTranslations("agents")
  const [selected, setSelected] = useState(agents[0]?.id)
  const testRef = useRef<HTMLDivElement>(null)
  const current = agents.find((a) => a.id === selected) ?? agents[0]

  function test(id: string) {
    setSelected(id)
    if (window.matchMedia("(max-width: 1023.98px)").matches) {
      requestAnimationFrame(() =>
        testRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }),
      )
    }
  }

  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="flex flex-col gap-4">
        {agents.map((a) => (
          <AgentCard
            key={a.id}
            agent={a}
            selected={agents.length > 1 && a.id === current?.id}
            onTest={() => test(a.id)}
          />
        ))}
        {upsellPlan && (
          <div className="flex flex-col gap-2 rounded-[20px] border-[1.5px] border-dashed border-input p-5 sm:p-6">
            <h3 className="text-[17px] font-extrabold">{t("upsellTitle", { plan: upsellPlan })}</h3>
            <p className="text-[15px] leading-normal text-foreground/75">{t("upsellDesc")}</p>
            <Link
              href="/app/billing"
              className="mt-1 inline-flex min-h-11 items-center gap-1.5 self-start text-[15px] font-bold text-link hover:underline"
            >
              {t("upsellCta")}
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>
        )}
      </div>
      {current && (
        <div ref={testRef} className="scroll-mt-20 lg:sticky lg:top-24">
          <Playground key={current.id} agentId={current.id} agentName={current.name} embedded />
        </div>
      )}
    </div>
  )
}
