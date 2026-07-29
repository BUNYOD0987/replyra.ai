"use client"

import { cn } from "@/lib/utils"
import { useChat } from "@ai-sdk/react"
import type { AgentUIMessage } from "@replyra/ai"
import { DefaultChatTransport } from "ai"
import { AlertCircle, Check, Copy, Loader2, RefreshCw, Send, Sparkles, Square } from "lucide-react"
import { useTranslations } from "next-intl"
import { useEffect, useRef, useState } from "react"

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3002"

export default function Playground({
  agentId,
  agentName,
}: {
  agentId: string
  agentName: string
}) {
  const t = useTranslations("promptStudio")
  const [input, setInput] = useState("")
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)

  const { messages, sendMessage, status, stop, error, setMessages } = useChat<AgentUIMessage>({
    transport: new DefaultChatTransport({
      api: `${API_URL}/chat`,
      credentials: "include", // send better-auth session cookie to :3002
      body: { agentId },
    }),
  })

  const busy = status === "submitted" || status === "streaming"

  // biome-ignore lint/correctness/useExhaustiveDependencies: scrollRef is a stable ref, not a dependency
  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    })
  }, [messages, status])

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const text = input.trim()
    if (!text || busy) return
    sendMessage({ text })
    setInput("")
  }

  function textOf(m: AgentUIMessage): string {
    return m.parts
      .filter((p) => p.type === "text")
      .map((p) => (p.type === "text" ? p.text : ""))
      .join("")
  }

  async function copy(m: AgentUIMessage) {
    try {
      await navigator.clipboard.writeText(textOf(m))
      setCopiedId(m.id)
      setTimeout(() => setCopiedId((id) => (id === m.id ? null : id)), 1600)
    } catch {
      // Буфер обмена закрыт политикой браузера — молча, кнопка просто не мигнёт.
    }
  }

  /** Переспросить то же самое: настройка промпта — это цикл «поправил → тот же
   *  вопрос → сравнил ответ», а перепечатывать вопрос вручную каждый раз мешает
   *  сравнивать. Срезаем последний ответ агента и отправляем вопрос заново. */
  function regenerate() {
    if (busy) return
    const lastUser = [...messages].reverse().find((m) => m.role === "user")
    if (!lastUser) return
    const lastUserIdx = messages.lastIndexOf(lastUser)
    setMessages(messages.slice(0, lastUserIdx))
    sendMessage({ text: textOf(lastUser) })
  }

  return (
    <div className="flex flex-col h-[600px] rounded-2xl border bg-card shadow-xs overflow-hidden">
      {/* Header */}
      <div className="flex items-center gap-3 px-5 py-4 border-b border-border">
        <div className="h-9 w-9 rounded-xl bg-primary/15 grid place-items-center">
          <Sparkles className="h-4 w-4 text-primary" />
        </div>
        <div>
          <div className="text-sm font-medium text-foreground">{agentName}</div>
          <div className="text-[11px] text-muted-foreground">Playground · {t("testMode")}</div>
        </div>
      </div>

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-5 py-5 space-y-3">
        {messages.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full text-center text-muted-foreground">
            <Sparkles className="h-8 w-8 mb-3 opacity-50" />
            <p className="text-sm">{t("emptyHint")}</p>
          </div>
        )}
        {messages.map((m, i) => {
          const text = textOf(m)
          const isAgent = m.role !== "user"
          const isLast = i === messages.length - 1
          return (
            <div
              key={m.id}
              className={cn("group flex flex-col", m.role === "user" ? "items-end" : "items-start")}
            >
              <div
                className={cn(
                  "max-w-[80%] px-4 py-2.5 text-sm leading-relaxed rounded-2xl whitespace-pre-wrap",
                  m.role === "user"
                    ? "bg-primary text-primary-foreground rounded-tr-md"
                    : "bg-accent text-foreground rounded-tl-md border border-border",
                )}
              >
                {text}
              </div>
              {/* Действия над ответом агента. На тач-устройствах hover не
                  существует, поэтому у последнего ответа они видны всегда. */}
              {isAgent && text && !busy && (
                <div
                  className={cn(
                    "mt-1 flex items-center gap-1 transition-opacity duration-300",
                    isLast
                      ? "opacity-100"
                      : "opacity-0 group-hover:opacity-100 focus-within:opacity-100",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => copy(m)}
                    aria-label={t("copy")}
                    title={t("copy")}
                    className="rounded-md p-1.5 text-muted-foreground transition-colors duration-300 hover:bg-accent hover:text-foreground"
                  >
                    {copiedId === m.id ? (
                      <Check className="h-3.5 w-3.5 text-success" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                  {isLast && (
                    <button
                      type="button"
                      onClick={regenerate}
                      aria-label={t("regenerate")}
                      title={t("regenerate")}
                      className="rounded-md p-1.5 text-muted-foreground transition-colors duration-300 hover:bg-accent hover:text-foreground"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              )}
            </div>
          )
        })}
        {status === "submitted" && (
          <div className="flex justify-start">
            <div className="bg-accent border border-border rounded-2xl rounded-tl-md px-4 py-3">
              <Loader2 className="h-4 w-4 animate-spin text-primary" />
            </div>
          </div>
        )}
        {/* Квота — отдельный случай, а не «попробуйте ещё раз»: пробовать
            бесполезно, пока не сменён тариф. Раньше владелец видел общий совет
            и жал отправку снова и снова. */}
        {error && /402|quota/i.test(error.message) && (
          <p className="flex items-center gap-1.5 text-xs text-destructive">
            <AlertCircle className="h-3.5 w-3.5" /> {t("errorQuota")}
          </p>
        )}
        {error && !/402|quota/i.test(error.message) && (
          <div className="flex items-center gap-1.5 text-[11px] text-red-400/80">
            <AlertCircle className="h-3.5 w-3.5" /> {t("error")}
          </div>
        )}
      </div>

      {/* Composer */}
      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 px-5 py-4 border-t border-border"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={t("inputPlaceholder")}
          className="flex-1 rounded-full bg-accent/50 border border-border px-4 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-primary/60"
        />
        {busy ? (
          <button
            type="button"
            onClick={() => stop()}
            className="h-9 w-9 rounded-full bg-accent grid place-items-center text-foreground hover:bg-accent/80 transition-colors"
            aria-label={t("stop")}
          >
            <Square className="h-3.5 w-3.5" />
          </button>
        ) : (
          <button
            type="submit"
            disabled={!input.trim()}
            className="h-9 w-9 rounded-full bg-primary grid place-items-center text-primary-foreground hover:bg-primary/90 disabled:opacity-40 transition-colors"
            aria-label={t("send")}
          >
            <Send className="h-4 w-4" />
          </button>
        )}
      </form>
    </div>
  )
}
