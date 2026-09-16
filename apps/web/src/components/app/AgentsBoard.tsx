"use client"

import AgentCard from "@/components/app/AgentCard"
import AgentLimitNotice from "@/components/app/AgentLimitNotice"
import Playground from "@/components/app/Playground"
import type { AgentLimit } from "@/lib/agent-limit"
import type { Agent } from "@replyra/db/schema"
import { useRef, useState } from "react"

/**
 * Агенты слева, тест выбранного — справа. На телефоне тест под списком, и
 * «Проверить» докручивает до него.
 */
export default function AgentsBoard({
  agents,
  limit,
}: {
  agents: Agent[]
  /** Лимит агентов тарифа: когда исчерпан — карточка с тарифом, где их больше. */
  limit: AgentLimit
}) {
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
        {limit.reached && <AgentLimitNotice limit={limit.limit} upsellPlan={limit.upsellPlan} />}
      </div>
      {current && (
        <div ref={testRef} className="scroll-mt-20 lg:sticky lg:top-24">
          <Playground key={current.id} agentId={current.id} agentName={current.name} embedded />
        </div>
      )}
    </div>
  )
}
