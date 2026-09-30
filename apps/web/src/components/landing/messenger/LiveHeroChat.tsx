import ChatBubble from "@/components/chat/ChatBubble"
import { heroTimeline, motionVars, thinkVars } from "@/lib/landing-motion"
import LiveChat from "./LiveChat"
import SourceFragment from "./SourceFragment"

export type HeroTurn =
  | { from: "customer"; lang: string; text: string; time: string }
  | {
      from: "agent"
      lang: string
      text: string
      time: string
      /** Подпись под ответом, когда он напечатан: «ответ на узбекском». */
      meta: string
      /** Пока «думает»: «Ищу в FAQ — Barakat.md». */
      searching: string
    }

/**
 * Разговор первого экрана, который «идёт» при каждом появлении: клиент пишет,
 * агент ищет в документе (точки в пузыре и блик по «Ищу в …»), ответ
 * проявляется по словам, в конце — строка документа, откуда он взят.
 * Разметка целиком серверная, анимация — CSS по задержкам из landing-motion.
 */
export default function LiveHeroChat({
  turns,
  fragment,
}: {
  turns: HeroTurn[]
  fragment: { source: string; text: string; label: string; lang: string }
}) {
  const timing = heroTimeline(turns)
  const end = timing.at(-1)?.doneAt ?? 0

  return (
    <LiveChat className="flex flex-col gap-3.5 bg-background/60 px-4 py-5 lg:px-5 lg:py-6">
      {turns.map((turn, i) => {
        const tm = timing[i]
        if (!tm) return null
        if (turn.from === "customer") {
          return (
            <ChatBubble
              key={tm.at}
              from="customer"
              lang={turn.lang}
              meta={turn.time}
              className="lc-rise"
              style={motionVars({ at: tm.at })}
            >
              {turn.text}
            </ChatBubble>
          )
        }
        const think = thinkVars(tm.at, tm.thinkUntil)
        return (
          <ChatBubble
            key={tm.at}
            from="agent"
            lang={turn.lang}
            className="lc-rise"
            style={motionVars({ at: tm.at })}
            bubbleClassName="relative"
            meta={
              <span className="grid text-xs *:[grid-area:1/1]">
                <span aria-hidden className="lc-think" style={think}>
                  <span className="shimmer-text font-medium">{turn.searching}</span>
                </span>
                <span
                  className="lc-after font-mono text-muted-foreground tabular-nums"
                  style={motionVars({ until: tm.doneAt })}
                >
                  {turn.time} · {turn.meta}
                </span>
              </span>
            }
          >
            {tm.words.map((w) => (
              <span key={w.at} className="lc-word" style={motionVars({ at: w.at })}>
                {w.text}
              </span>
            ))}
            <span
              aria-hidden
              className="lc-think absolute top-1/2 left-4 flex -translate-y-1/2 gap-1"
              style={think}
            >
              {/* Сдвиг точки — в --d: CSS прибавляет его к началу фазы (--at). */}
              {[0, 150, 300].map((d) => (
                <span
                  key={d}
                  className="lc-dot size-1.5 rounded-full bg-muted-foreground"
                  style={motionVars({ d })}
                />
              ))}
            </span>
          </ChatBubble>
        )
      })}
      <SourceFragment {...fragment} className="lc-rise" style={motionVars({ at: end + 250 })} />
    </LiveChat>
  )
}
