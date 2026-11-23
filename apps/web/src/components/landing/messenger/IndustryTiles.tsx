import ChatBubble from "@/components/chat/ChatBubble"
import { heroTimeline, motionVars } from "@/lib/landing-motion"
import { cn } from "@/lib/utils"
import { Check } from "lucide-react"
import { getTranslations } from "next-intl/server"
import LiveChat from "./LiveChat"

/**
 * Отрасли — bento (Inspora, 21st.dev): вместо четырёх одинаковых текстовых
 * карточек плитки разного размера, и в каждой одна короткая сценка на тех же
 * пузырях, что в чате первого экрана. Реплики — примеры, а не данные продукта.
 * «Ваша отрасль» — не диалог, а три файла, которые агент «изучает» по очереди.
 * Ровно четыре плитки под четыре отрасли; ритм 7+5 / 5+7.
 */

// Темп сценок короче героя: без «думает», плитки маленькие.
const PACE = { start: 250, afterCustomer: 450, think: 350, afterAgent: 400 }
const TILE = "flex flex-col gap-5 rounded-[20px] border border-border bg-card p-6"

export default async function IndustryTiles() {
  const t = await getTranslations("home.industries")
  const tf = await getTranslations("home.files")
  const files = [
    ["price", "XLSX"],
    ["terms", "DOCX"],
    ["catalog", "PDF"],
  ] as const

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-12">
      <Tile title={t("shop")} desc={t("shopDesc")} className="lg:col-span-7">
        <Dialog q={t("dialog.shopQ")} a={t("dialog.shopA")} />
      </Tile>
      {/* Еда — единственная плитка с зелёной подложкой: «кухня закрыта, а
          агент отвечает» — та же история, что и ночь первого экрана. */}
      <Tile
        title={t("food")}
        desc={t("foodDesc")}
        className="border-online/25 bg-online-soft/30 lg:col-span-5"
      >
        <Dialog q={t("dialog.foodQ")} a={t("dialog.foodA")} />
      </Tile>
      <Tile title={t("clinic")} desc={t("clinicDesc")} className="lg:col-span-5">
        <Dialog q={t("dialog.clinicQ")} a={t("dialog.clinicA")} />
      </Tile>
      <Tile
        title={t("yours")}
        desc={t("yoursDesc")}
        className="border-dashed border-foreground/25 lg:col-span-7"
      >
        <LiveChat className="mt-auto flex flex-col gap-2.5">
          <ul className="flex flex-wrap gap-2">
            {files.map(([key, ext], i) => (
              <li
                key={key}
                className="lc-rise inline-flex h-8 items-center gap-2 rounded-full border border-border bg-background px-2.5 pr-3 text-[13px] font-medium"
                style={motionVars({ at: 200 + i * 350 })}
              >
                <span className="grid h-4 min-w-6 place-items-center rounded-[4px] bg-foreground px-1 text-[11px] font-extrabold tracking-wide text-background">
                  {ext}
                </span>
                {tf(key)}
                <span
                  className="lc-rise inline-flex items-center gap-1 text-xs text-link"
                  style={motionVars({ at: 650 + i * 350 })}
                >
                  <Check className="size-3.5" strokeWidth={2.8} />
                  {t("learned")}
                </span>
              </li>
            ))}
          </ul>
          <ChatBubble from="agent" size="sm" className="lc-rise" style={motionVars({ at: 1900 })}>
            {t("yoursReady")}
          </ChatBubble>
        </LiveChat>
      </Tile>
    </div>
  )
}

function Tile({
  title,
  desc,
  className,
  children,
}: {
  title: string
  desc: string
  className?: string
  children: React.ReactNode
}) {
  return (
    <div className={cn(TILE, className)}>
      <div className="flex flex-col gap-2">
        <span className="text-lg font-bold tracking-[-0.01em]">{title}</span>
        <p className="text-[15px] leading-relaxed text-muted-foreground">{desc}</p>
      </div>
      {children}
    </div>
  )
}

/** Две реплики: покупатель спрашивает, агент отвечает — по задержкам landing-motion. */
function Dialog({ q, a }: { q: string; a: string }) {
  const [tq, ta] = heroTimeline(
    [
      { from: "customer", text: q },
      { from: "agent", text: a },
    ],
    PACE,
  )
  return (
    <LiveChat className="mt-auto flex flex-col gap-2">
      <ChatBubble
        from="customer"
        size="sm"
        className="lc-rise"
        style={motionVars({ at: tq?.at ?? 0 })}
      >
        {q}
      </ChatBubble>
      <ChatBubble
        from="agent"
        size="sm"
        className="lc-rise"
        style={motionVars({ at: ta?.at ?? 0 })}
      >
        {ta?.words.map((w) => (
          <span key={w.at} className="lc-word" style={motionVars({ at: w.at })}>
            {w.text}
          </span>
        ))}
      </ChatBubble>
    </LiveChat>
  )
}
