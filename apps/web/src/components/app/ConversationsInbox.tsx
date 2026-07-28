"use client"

import { api } from "@/lib/api"
import { Loader2, MessageSquare } from "lucide-react"
import { useFormatter, useTranslations } from "next-intl"
import { useRef, useState } from "react"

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

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
      <div className="rounded-2xl border bg-card shadow-xs overflow-hidden">
        {items.map((c, i) => (
          <button
            key={c.id}
            type="button"
            onClick={() => open(c.id)}
            aria-current={c.id === openId}
            className={`flex w-full items-center gap-4 px-5 py-4 text-left transition-colors hover:bg-accent/50 ${
              i !== items.length - 1 ? "border-b border-border" : ""
            } ${c.id === openId ? "bg-accent/60" : ""}`}
          >
            <span className="h-10 w-10 shrink-0 rounded-full bg-primary/15 grid place-items-center text-sm font-semibold text-primary">
              {(c.contactName ?? "?").charAt(0).toUpperCase()}
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2">
                <span className="truncate text-sm font-medium text-foreground">
                  {c.contactName ?? t("unknownContact")}
                </span>
                <span className="rounded bg-accent px-1.5 py-0.5 text-[10px] text-muted-foreground">
                  {CHANNEL_LABEL[c.channel] ?? t(`channel_${c.channel}`)}
                </span>
                {c.status === "handoff" && (
                  <span className="rounded bg-warning/15 px-1.5 py-0.5 text-[10px] text-warning">
                    {t("statusHandoff")}
                  </span>
                )}
              </span>
              <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                {c.lastMessage}
              </span>
            </span>
            <span className="shrink-0 text-[11px] text-muted-foreground">
              {format.relativeTime(new Date(c.lastMessageAt), nowDate)}
            </span>
          </button>
        ))}
      </div>

      <div
        ref={threadRef}
        className="rounded-2xl border bg-card shadow-xs p-5 min-h-[20rem] scroll-mt-4"
      >
        {!active ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 py-16 text-center">
            <MessageSquare className="h-6 w-6 text-muted-foreground" strokeWidth={1.5} />
            <p className="text-sm text-muted-foreground">{t("openTranscript")}</p>
          </div>
        ) : (
          <>
            <div className="mb-4 border-b border-border pb-3">
              <h3 className="text-sm font-semibold text-foreground">
                {active.contactName ?? t("unknownContact")}
              </h3>
              <p className="text-xs text-muted-foreground">
                {CHANNEL_LABEL[active.channel] ?? t(`channel_${active.channel}`)} ·{" "}
                {active.agentName} · {t("messages", { count: active.messageCount })}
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
                  className="text-[11px] text-muted-foreground underline-offset-2 transition-colors hover:text-foreground hover:underline"
                >
                  {humanInCharge ? t("resumeAi") : t("takeOver")}
                </button>
              </div>
              {noOutbound && <p className="mt-2 text-[11px] text-warning">{t("noOutboundWarn")}</p>}
            </div>

            {loading && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
            {error && <p className="text-xs text-destructive">{error}</p>}

            <div className="space-y-3">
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

            <form onSubmit={sendReply} className="mt-4 border-t border-border pt-3">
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
                  className="h-10 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-all hover:bg-primary/90 disabled:opacity-40 flex items-center gap-2"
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
