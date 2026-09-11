import ChatBubble from "@/components/chat/ChatBubble"
import { Button } from "@/components/ui/button"
import { heroTimeline, motionVars, streamWords } from "@/lib/landing-motion"
import { cn } from "@/lib/utils"
import { Check, Send } from "lucide-react"
import { getTranslations } from "next-intl/server"
import LiveChat from "./LiveChat"

/**
 * Три мини-экрана кабинета к трём шагам (Originkit «Steps to Start»): не
 * нарисованные скриншоты, а те же примитивы, что в кабинете, — поле 48 px,
 * пилюли, кнопка, пузыри. Каждый экран проигрывается заново, попав в поле
 * зрения (LiveChat), а StepsRail подсвечивает соответствующий пункт слева.
 * Декоративны: aria-hidden, кнопки — span в стилях кнопки.
 */

const SCREEN =
  "flex flex-col gap-4 rounded-[20px] border border-border bg-card p-5 lg:p-6 scroll-mt-32"

export function StepHeading({
  n,
  kicker,
  title,
  desc,
  className,
  rail = true,
}: {
  n: number
  kicker: string
  title: string
  desc: string
  className?: string
  /** false — подпись над экраном на телефоне: её не приглушать. */
  rail?: boolean
}) {
  return (
    <div
      data-rail={rail ? n : undefined}
      className={cn("flex flex-col gap-2 transition-opacity duration-500", className)}
    >
      <span className="font-mono text-[13px] text-link">{kicker}</span>
      <span className="text-xl font-bold tracking-[-0.01em]">{title}</span>
      <p className="text-base leading-relaxed text-muted-foreground">{desc}</p>
    </div>
  )
}

export async function CreateAgentScreen() {
  const t = await getTranslations("home.steps.screen")
  const words = streamWords(t("value"), 400)
  const done = (words.at(-1)?.at ?? 0) + 500
  return (
    <LiveChat className={SCREEN}>
      {/* Декоративное поле: div, а не label/input — экран не для ввода. */}
      <div className="flex flex-col gap-1.5 text-[13px] font-semibold text-muted-foreground">
        {t("name")}
        <span className="flex h-12 items-center rounded-[14px] border border-input bg-background px-4 text-[15px] font-normal text-foreground">
          {/* Слова в одном inline-контейнере: как flex-элементы они теряли
              бы пробел в конце («BarakatMarket»). */}
          <span>
            {words.map((w) => (
              <span key={w.at} className="lc-word" style={motionVars({ at: w.at })}>
                {w.text}
              </span>
            ))}
            <span className="lc-caret" />
          </span>
        </span>
      </div>
      <div className="flex gap-1.5">
        {(["UZ", "RU", "EN"] as const).map((l, i) => (
          <span
            key={l}
            className={cn(
              "lc-rise inline-flex h-9 items-center rounded-full border px-3.5 text-[13px] font-bold",
              i === 0
                ? "border-transparent bg-primary text-primary-foreground"
                : "border-border text-muted-foreground",
            )}
            style={motionVars({ at: done + i * 120 })}
          >
            {l}
          </span>
        ))}
      </div>
      <Button asChild className="lc-rise w-fit">
        <span style={motionVars({ at: done + 500 })}>{t("create")}</span>
      </Button>
    </LiveChat>
  )
}

export async function KnowledgeScreen() {
  const t = await getTranslations("home.steps.screen")
  const tf = await getTranslations("home.files")
  const files = [
    ["price", "XLSX"],
    ["terms", "DOCX"],
    ["catalog", "PDF"],
  ] as const
  return (
    <LiveChat className={cn(SCREEN, "gap-2.5")}>
      {files.map(([key, ext], i) => {
        const at = 300 + i * 900
        return (
          <div
            key={key}
            className="lc-rise flex h-12 items-center gap-3 rounded-[14px] border border-border bg-background px-3.5 text-[14px]"
            style={motionVars({ at })}
          >
            <span className="grid h-4 min-w-6 place-items-center rounded-[4px] bg-foreground px-1 text-[8px] font-extrabold tracking-wide text-background">
              {ext}
            </span>
            <span className="min-w-0 flex-1 truncate font-medium">{tf(key)}</span>
            <span className="grid text-[13px] *:[grid-area:1/1] *:justify-self-end">
              <span className="lc-think" style={motionVars({ at: at + 200, until: at + 1300 })}>
                <span className="shimmer-text">{t("reading")}</span>
              </span>
              <span
                className="lc-after inline-flex items-center gap-1 font-semibold text-link"
                style={motionVars({ until: at + 1300 })}
              >
                <Check className="size-3.5" strokeWidth={2.8} />
                {t("ready")}
              </span>
            </span>
          </div>
        )
      })}
    </LiveChat>
  )
}

export async function ChannelScreen() {
  const t = await getTranslations("home.steps.screen")
  const [q, a] = heroTimeline(
    [
      { from: "customer", text: t("firstQ") },
      { from: "agent", text: t("firstA") },
    ],
    { start: 1200, afterCustomer: 500, think: 500, afterAgent: 400 },
  )
  return (
    <LiveChat className={SCREEN}>
      <div
        className="lc-rise flex items-center gap-3 rounded-[14px] border border-border bg-background px-3.5 py-3"
        style={motionVars({ at: 200 })}
      >
        <span className="grid size-9 place-items-center rounded-full bg-[#2aabee] text-white">
          <Send className="size-4 -translate-x-px translate-y-px" strokeWidth={2.2} />
        </span>
        <span className="min-w-0 flex-1 truncate text-[15px] font-bold">@barakat_bot</span>
        <span
          className="lc-rise inline-flex items-center gap-1.5 rounded-full bg-online-soft px-2.5 py-1 text-xs font-semibold text-link"
          style={motionVars({ at: 700 })}
        >
          <span className="size-1.5 rounded-full bg-online" />
          {t("connected")}
        </span>
      </div>
      <div className="flex flex-col gap-2">
        <ChatBubble
          from="customer"
          size="sm"
          className="lc-rise"
          style={motionVars({ at: q?.at ?? 0 })}
        >
          {t("firstQ")}
        </ChatBubble>
        <ChatBubble
          from="agent"
          size="sm"
          className="lc-rise"
          style={motionVars({ at: a?.at ?? 0 })}
        >
          {a?.words.map((w) => (
            <span key={w.at} className="lc-word" style={motionVars({ at: w.at })}>
              {w.text}
            </span>
          ))}
        </ChatBubble>
      </div>
    </LiveChat>
  )
}
