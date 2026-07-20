"use client"

import { api } from "@/lib/api"
import { Loader2, MessageSquare } from "lucide-react"
import { useFormatter, useTranslations } from "next-intl"
import { useState } from "react"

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

type TranscriptMessage = { id: string; role: string; text: string; createdAt: string }

const CHANNEL_LABEL: Record<string, string> = {
  web: "Web",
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

  async function open(id: string) {
    setOpenId(id)
    setMessages([])
    setError("")
    setLoading(true)
    try {
      const { data, error: reqError } = await api.conversations({ id }).get()
      // The 404 branch shares the success type here, so narrow on the payload
      // rather than trusting the absence of `error`.
      if (reqError || !data || !("messages" in data)) {
        setError(t("notFound"))
        return
      }
      setMessages(data.messages)
    } finally {
      setLoading(false)
    }
  }

  const active = items.find((i) => i.id === openId)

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
                  {CHANNEL_LABEL[c.channel] ?? c.channel}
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

      <div className="rounded-2xl border bg-card shadow-xs p-5 min-h-[20rem]">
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
                {CHANNEL_LABEL[active.channel] ?? active.channel} · {active.agentName} ·{" "}
                {t("messages", { count: active.messageCount })}
              </p>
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
                    {m.role === "assistant" ? t("you") : t("contact")} ·{" "}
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
          </>
        )}
      </div>
    </div>
  )
}
