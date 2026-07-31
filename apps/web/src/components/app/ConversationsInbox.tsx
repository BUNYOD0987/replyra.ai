"use client"

import { Skeleton } from "@/components/ui/skeleton"
import { api } from "@/lib/api"
import { Loader2, MessageSquare } from "lucide-react"
import { useFormatter, useTranslations } from "next-intl"
import { useEffect, useRef, useState } from "react"

type Item = {
  id: string
  contactName: string | null
  channel: string
  agentName: string
  status: string
  lastMessageAt: string
  lastMessage: string
  lastRole: string | null
  messageCount: number
}

type TranscriptMessage = {
  id: string
  role: string
  text: string
  createdAt: string
  operator?: boolean
}

/** Platform names stay untranslated (they are brands); the two web-ish
 *  channels need a word, so they come from the locale. */
const CHANNEL_LABEL: Record<string, string> = {
  telegram: "Telegram",
  instagram: "Instagram",
  whatsapp: "WhatsApp",
}

/** Клавиши перехода по списку. j/k — привычка из почтовых клиентов; список и
 *  поле ответа стоят в разных колонках, так что с набором текста не спорят. */
const NEXT_KEYS = new Set(["ArrowDown", "j"])
const PREV_KEYS = new Set(["ArrowUp", "k"])

/**
 * `now` comes from the server render rather than `new Date()` here: relative
 * times computed independently on both sides land a minute apart often enough
 * that React reports a hydration mismatch, and next-intl warns about exactly
 * this. One instant, passed down, renders identically in both places.
 */
export default function ConversationsInbox({ items, now }: { items: Item[]; now: string }) {
  const t = useTranslations("conversationsB")
  const format = useFormatter()
  const nowDate = new Date(now)
  const [openId, setOpenId] = useState<string | null>(null)
  const [messages, setMessages] = useState<TranscriptMessage[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [statuses, setStatuses] = useState<Record<string, string>>({})
  const [draft, setDraft] = useState("")
  const [sending, setSending] = useState(false)
  const threadRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const rowRefs = useRef<(HTMLButtonElement | null)[]>([])

  // Переписка растёт вниз, а лента теперь скроллится внутри себя: без этого
  // открытый диалог показывал самое СТАРОЕ сообщение, и последнее — то самое,
  // на которое надо отвечать — оставалось за нижней кромкой ленты.
  useEffect(() => {
    const el = scrollRef.current
    if (!el || messages.length === 0) return
    el.scrollTop = el.scrollHeight
  }, [messages])

  async function open(id: string) {
    setOpenId(id)
    setMessages([])
    setError("")
    setLoading(true)
    // Ниже lg список и переписка стоят колонкой: открытая переписка оказывается
    // за нижней кромкой экрана, и тап по диалогу выглядит как «ничего не произошло».
    if (window.matchMedia("(max-width: 1023.98px)").matches) {
      requestAnimationFrame(() =>
        threadRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }),
      )
    }
    try {
      const { data, error: reqError } = await api.conversations({ id }).get()
      // The 404 branch shares the success type here, so narrow on the payload
      // rather than trusting the absence of `error`.
      if (reqError || !data || !("messages" in data)) {
        setError(t("notFound"))
        return
      }
      setMessages(data.messages)
      setStatuses((prev) => ({ ...prev, [id]: data.conversation.status }))
    } finally {
      setLoading(false)
    }
  }

  /** Стрелки и j/k водят фокус по строкам, Enter открывает нативно (это
   *  кнопки), Esc закрывает переписку. Без этого «keyboard-first» оставался
   *  видимой рамкой фокуса, но не навигацией. */
  function onListKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Escape") {
      setOpenId(null)
      return
    }
    const forward = NEXT_KEYS.has(e.key)
    if (!forward && !PREV_KEYS.has(e.key)) return
    e.preventDefault()
    const current = rowRefs.current.findIndex((el) => el === document.activeElement)
    const step = forward ? 1 : -1
    const next = current === -1 ? 0 : (current + step + items.length) % items.length
    rowRefs.current[next]?.focus()
  }

  async function sendReply(e: React.FormEvent) {
    e.preventDefault()
    if (!openId || !draft.trim() || sending) return
    setSending(true)
    setError("")
    try {
      const { data, error: reqError } = await api
        .conversations({ id: openId })
        .reply.post({ text: draft.trim() })
      if (reqError || !data || !("status" in data)) {
        const code = (reqError as { value?: { error?: string } } | undefined)?.value?.error
        setError(t(code === "channel_not_reachable" ? "errUnreachable" : "errReply"))
        return
      }
      setDraft("")
      setStatuses((prev) => ({ ...prev, [openId]: data.status }))
      await open(openId)
    } finally {
      setSending(false)
    }
  }

  async function toggleAgent(enabled: boolean) {
    if (!openId) return
    setError("")
    const { data } = await api.conversations({ id: openId }).agent.post({ enabled })
    if (data && "status" in data) setStatuses((prev) => ({ ...prev, [openId]: data.status }))
  }

  const active = items.find((i) => i.id === openId)
  const activeStatus = openId ? (statuses[openId] ?? active?.status ?? "active") : "active"
  const humanInCharge = activeStatus === "handoff"
  // Каналы, куда из панели дописать нельзя: посетитель сайта и проверки в
  // Playground живут только пока открыта страница, обратного адреса у них нет.
  // Раньше владелец узнавал об этом ПОСЛЕ того, как перехватил диалог и
  // напечатал ответ: бот к тому моменту уже замолчал, а сообщение так никуда
  // и не уходило — клиент оставался вообще без ответа.
  const noOutbound = active?.channel === "widget" || active?.channel === "web"

  const channelLabel = (channel: string) => CHANNEL_LABEL[channel] ?? t(`channel_${channel}`)

  // Пустая правая панель занимает половину экрана — значит, обязана что-то
  // сообщать. «Последнее слово за клиентом» и есть очередь на ответ.
  const waiting = items.filter((c) => c.lastRole === "user")
  const oldestWaiting = waiting.reduce<Item | null>(
    (acc, c) => (!acc || new Date(c.lastMessageAt) < new Date(acc.lastMessageAt) ? c : acc),
    null,
  )

  return (
    // Высота вьюпорта, а не высота содержимого: раньше переписка занимала
    // ~600px при экране в 900 и нижняя треть страницы оставалась серой, а поле
    // ответа висело посередине — в мессенджерах оно всегда внизу. Теперь обе
    // колонки скроллятся внутри себя, а композер прижат к нижней кромке.
    <div className="grid gap-4 lg:h-[calc(100dvh-13rem)] lg:min-h-[26rem] lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
      {/* max-h, а не h: короткий список не должен растягиваться в высокую
          пустую карточку, длинный — скроллится внутри себя. */}
      <div
        onKeyDown={onListKeyDown}
        className="overflow-hidden rounded-2xl border bg-card shadow-xs lg:max-h-full lg:self-start lg:overflow-y-auto"
      >
        {items.map((c, i) => {
          const isOpen = c.id === openId
          const isHandoff = (statuses[c.id] ?? c.status) === "handoff"
          return (
            <button
              key={c.id}
              type="button"
              ref={(el) => {
                rowRefs.current[i] = el
              }}
              onClick={() => open(c.id)}
              aria-current={isOpen}
              // ~54px вместо ~100px: владелец живёт в этом списке весь день, и
              // на экран влезало всего шесть диалогов. Полоса слева вместо
              // еле заметной заливки — выделение читалось только в светлой теме.
              className={`relative flex w-full items-start gap-3 px-3 py-2.5 text-left transition-colors before:absolute before:inset-y-0 before:left-0 before:w-0.5 before:content-[''] hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/60 ${
                i !== items.length - 1 ? "border-b border-border" : ""
              } ${isOpen ? "bg-accent before:bg-primary" : "before:bg-transparent"}`}
            >
              <span className="relative mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary/15 text-xs font-semibold text-primary">
                {(c.contactName ?? "?").charAt(0).toUpperCase()}
                {/* Точка вместо текстового бейджа: «передан человеку» — самая
                    длинная подпись в наборе, она переносилась на две строки и
                    выдавливала имя в многоточие уже на 1440px. */}
                {isHandoff && (
                  <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-warning ring-2 ring-card">
                    <span className="sr-only">{t("statusHandoff")}</span>
                  </span>
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-2">
                  <span
                    className={`min-w-0 flex-1 truncate text-[13px] ${
                      isOpen ? "font-semibold text-foreground" : "font-medium text-foreground"
                    }`}
                  >
                    {c.contactName ?? t("unknownContact")}
                  </span>
                  <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">
                    {/* short, а не narrow: narrow в русском даёт «-1 ч» —
                        минус перед числом читается как ошибка вёрстки. */}
                    {format.relativeTime(new Date(c.lastMessageAt), {
                      now: nowDate,
                      style: "short",
                    })}
                  </span>
                </span>
                <span className="mt-0.5 flex items-baseline gap-1.5 text-[11px] text-muted-foreground">
                  <span className="shrink-0">{channelLabel(c.channel)}</span>
                  <span aria-hidden="true">·</span>
                  <span className="truncate">{c.lastMessage}</span>
                </span>
              </span>
            </button>
          )
        })}
      </div>

      <div
        ref={threadRef}
        // На телефоне высота тоже ограничена: без неё поле ответа уезжало за
        // нижнюю кромку длинной переписки. 70dvh, а не полный экран — тот
        // прыгает вместе с адресной строкой мобильного браузера.
        className="flex h-[70dvh] min-h-[20rem] flex-col overflow-hidden rounded-2xl border bg-card shadow-xs scroll-mt-4 lg:h-full"
      >
        {!active ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
            <MessageSquare className="h-6 w-6 text-muted-foreground" strokeWidth={1.5} />
            {waiting.length > 0 ? (
              <>
                <p className="text-sm font-medium text-foreground">
                  {t("waiting", { count: waiting.length })}
                </p>
                {oldestWaiting && (
                  <p className="text-xs text-muted-foreground">
                    {t("waitingOldest", {
                      name: oldestWaiting.contactName ?? t("unknownContact"),
                      time: format.relativeTime(new Date(oldestWaiting.lastMessageAt), {
                        now: nowDate,
                        style: "short",
                      }),
                    })}
                  </p>
                )}
              </>
            ) : (
              <p className="text-sm text-foreground">{t("allAnswered")}</p>
            )}
            <p className="mt-3 text-xs text-muted-foreground">{t("openTranscript")}</p>
            <p className="text-[11px] text-muted-foreground/70">{t("keyboardHint")}</p>
          </div>
        ) : (
          <>
            <div className="shrink-0 border-b border-border px-5 py-3">
              <h3 className="text-sm font-semibold text-foreground">
                {active.contactName ?? t("unknownContact")}
              </h3>
              <p className="text-xs text-muted-foreground">
                {channelLabel(active.channel)} · {active.agentName} ·{" "}
                {t("messages", { count: active.messageCount })}
              </p>
              <div className="mt-2 flex items-center gap-2">
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] ${
                    humanInCharge ? "bg-warning/15 text-warning" : "bg-success/15 text-success"
                  }`}
                >
                  {humanInCharge ? t("aiOff") : t("aiOn")}
                </span>
                <button
                  type="button"
                  onClick={() => toggleAgent(humanInCharge)}
                  className="rounded text-[11px] text-muted-foreground underline-offset-2 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
                >
                  {humanInCharge ? t("resumeAi") : t("takeOver")}
                </button>
              </div>
              {noOutbound && <p className="mt-2 text-[11px] text-warning">{t("noOutboundWarn")}</p>}
            </div>

            <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
              {/* Каркас, а не спиннер: он показывает, ЧТО грузится, и панель не
                  прыгает от пустоты сразу к тексту. */}
              {loading && (
                <output aria-busy="true" className="block space-y-3">
                  <span className="flex flex-col items-start gap-1">
                    <Skeleton className="h-2.5 w-24" />
                    <Skeleton className="h-9 w-[60%] rounded-2xl" />
                  </span>
                  <span className="flex flex-col items-end gap-1">
                    <Skeleton className="h-2.5 w-20" />
                    <Skeleton className="h-14 w-[75%] rounded-2xl" />
                  </span>
                  <span className="flex flex-col items-start gap-1">
                    <Skeleton className="h-2.5 w-24" />
                    <Skeleton className="h-9 w-[50%] rounded-2xl" />
                  </span>
                </output>
              )}
              {error && <p className="text-xs text-destructive">{error}</p>}
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex flex-col ${m.role === "assistant" ? "items-end" : "items-start"}`}
                >
                  <span className="mb-1 text-[10px] text-muted-foreground">
                    {m.role === "assistant"
                      ? m.operator
                        ? t("operator")
                        : t("you")
                      : t("contact")}{" "}
                    ·{" "}
                    {format.dateTime(new Date(m.createdAt), {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                  <p
                    className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-3.5 py-2 text-sm ${
                      m.role === "assistant"
                        ? "bg-primary/10 text-foreground"
                        : "bg-accent text-foreground"
                    }`}
                  >
                    {m.text}
                  </p>
                </div>
              ))}
            </div>

            <form onSubmit={sendReply} className="shrink-0 border-t border-border px-5 py-3">
              {humanInCharge && !noOutbound && (
                <p className="mb-2 text-[11px] text-muted-foreground">{t("handoffHint")}</p>
              )}
              <div className="flex gap-2">
                <input
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  disabled={noOutbound}
                  placeholder={noOutbound ? t("noOutboundPh") : t("replyPh")}
                  className="h-10 flex-1 rounded-lg bg-accent/50 border border-border px-3 text-sm text-foreground placeholder:text-muted-foreground/60 outline-none focus:border-primary/40"
                />
                <button
                  type="submit"
                  disabled={sending || noOutbound || !draft.trim()}
                  className="h-10 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-all hover:bg-primary/90 disabled:opacity-40 flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:ring-offset-2"
                >
                  {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  {t("sendReply")}
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  )
}
