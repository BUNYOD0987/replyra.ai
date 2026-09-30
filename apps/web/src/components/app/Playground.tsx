"use client"

import ChatBubble from "@/components/chat/ChatBubble"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Link } from "@/i18n/routing"
import { cn } from "@/lib/utils"
import { useChat } from "@ai-sdk/react"
import type { AgentUIMessage } from "@replyra/ai"
import { DefaultChatTransport } from "ai"
import { AlertCircle, Check, Copy, Loader2, RefreshCw, Send, Square } from "lucide-react"
import { useTranslations } from "next-intl"
import { useEffect, useRef, useState } from "react"

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3002"

/**
 * Тест агента: владелец пишет так, как написал бы клиент, и видит ответ.
 * Клиенты этот диалог не видят. `embedded` — панель рядом со списком агентов,
 * без него — отдельная страница песочницы.
 */
export default function Playground({
  agentId,
  agentName,
  embedded = false,
  askOnOpen = false,
  className,
}: {
  agentId: string
  agentName: string
  embedded?: boolean
  /** Чек-лист: сразу задать вопрос по прайсу, не заставляя его придумывать. */
  askOnOpen?: boolean
  className?: string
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

  // Строгий режим React v18+ монтирует эффект дважды (dev), а на медленных
  // устройствах второй mount может прийти позже 4-секундного sessionStorage-
  // окна, и вопрос улетит дважды — клиент видит «402» или дубль-сообщение.
  // useRef «fired» гарантирует один вызов независимо от повторных mount-ов.
  const fired = useRef(false)
  // biome-ignore lint/correctness/useExhaustiveDependencies: один вопрос на открытие ?ask=1
  useEffect(() => {
    if (!askOnOpen || fired.current) return
    fired.current = true
    sendMessage({ text: t("starterQuestion") })
  }, [askOnOpen, agentId])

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

  const lastAgentIdx = messages.findLastIndex((m) => m.role !== "user")

  return (
    <div
      className={cn(
        "flex flex-col gap-4 rounded-[20px] border bg-card p-5",
        // Отдельная страница: на телефоне высоту задаёт страница (flex-1 в её
        // колонке высотой в экран), с планшета — фиксированные 640px. На
        // низком экране (телефон боком) ужимаются отступы, иначе поле ввода
        // не помещается над нижней панелью.
        embedded
          ? "h-[560px] lg:h-[calc(100dvh-15rem)] lg:max-h-[760px]"
          : "min-h-[20rem] flex-1 md:h-[640px] md:flex-none [@media(max-height:500px)]:min-h-[10rem] [@media(max-height:500px)]:gap-2 [@media(max-height:500px)]:p-3",
        className,
      )}
    >
      <div
        className={cn(
          "flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1",
          // На низком экране строка уступает место полю ввода: что это
          // проверка, говорит и заголовок страницы.
          !embedded && "[@media(max-height:500px)]:hidden",
        )}
      >
        <div className="min-w-0">
          <h2 className="text-lg font-extrabold tracking-[-0.02em]">{t("test")}</h2>
          <p className="truncate text-[13px] text-muted-foreground">
            {t("testFor", { name: agentName })}
          </p>
        </div>
        <span className="text-xs text-muted-foreground">{t("testMode")}</span>
      </div>

      <div
        ref={scrollRef}
        className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto rounded-2xl bg-background p-4"
      >
        {messages.length === 0 && (
          <p className="m-auto max-w-[18rem] text-center text-sm text-muted-foreground">
            {t("emptyHint")}
          </p>
        )}
        {messages.map((m, i) => {
          const text = textOf(m)
          if (m.role === "user") {
            return (
              <ChatBubble key={m.id} from="customer" size="sm">
                <span className="whitespace-pre-wrap">{text}</span>
              </ChatBubble>
            )
          }
          const isLast = i === lastAgentIdx
          return (
            <ChatBubble
              key={m.id}
              from="agent"
              size="sm"
              className="group"
              meta={
                text && !busy ? (
                  // Действия над ответом. На тач-устройствах hover не существует,
                  // поэтому у последнего ответа они видны всегда.
                  <div
                    className={cn(
                      "flex flex-wrap items-center gap-1 transition-opacity",
                      isLast
                        ? "opacity-100"
                        : "opacity-0 group-hover:opacity-100 focus-within:opacity-100",
                    )}
                  >
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-9 px-3 text-[13px]"
                      onClick={() => copy(m)}
                    >
                      {copiedId === m.id ? (
                        <Check className="size-4 text-link" />
                      ) : (
                        <Copy className="size-4" />
                      )}
                      {copiedId === m.id ? t("copied") : t("copy")}
                    </Button>
                    {isLast && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-9 px-3 text-[13px]"
                        onClick={regenerate}
                      >
                        <RefreshCw className="size-4" />
                        {t("regenerate")}
                      </Button>
                    )}
                  </div>
                ) : undefined
              }
            >
              <span className="whitespace-pre-wrap">{text}</span>
            </ChatBubble>
          )
        })}
        {status === "submitted" && (
          <div className="self-start rounded-[18px_18px_18px_6px] border bg-card px-4 py-3">
            <Loader2 className="size-4 animate-spin text-muted-foreground" />
          </div>
        )}
        {/* Квота — отдельный случай, а не «попробуйте ещё раз»: пробовать
            бесполезно, пока не сменён тариф. Раньше владелец видел общий совет
            и жал отправку снова и снова. */}
        {error && (
          <p className="flex items-center gap-1.5 text-sm font-medium text-destructive">
            <AlertCircle className="size-4 shrink-0" />
            {/402|quota/i.test(error.message) ? t("errorQuota") : t("error")}
          </p>
        )}
      </div>

      {askOnOpen && !busy && messages.some((m) => m.role !== "user" && textOf(m)) && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-online-soft px-4 py-3">
          <p className="min-w-0 flex-1 text-[15px] leading-normal text-foreground">
            {t("afterAsk")}
          </p>
          <Button asChild>
            <Link href="/app/integrations">
              {t("afterAskCta")}
              <Send className="size-4" />
            </Link>
          </Button>
        </div>
      )}

      <form onSubmit={handleSubmit} className="flex items-center gap-2.5">
        <Input
          id={`playground-${agentId}`}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          // Как у виджета: длиннее сервер всё равно обрежет (lib/chat-history.ts).
          maxLength={2000}
          placeholder={t("inputPlaceholder")}
          aria-label={t("inputPlaceholder")}
          className="flex-1 rounded-full border-[1.5px]"
        />
        {/* aria-label обязателен: ниже sm подпись скрыта (display:none не
            даёт имени), и скринридер читал просто «кнопка». */}
        {busy ? (
          <Button
            type="button"
            variant="outline"
            className="h-12"
            onClick={() => stop()}
            aria-label={t("stop")}
          >
            <Square className="size-3.5" />
            <span className="hidden sm:inline">{t("stop")}</span>
          </Button>
        ) : (
          <Button type="submit" className="h-12" disabled={!input.trim()} aria-label={t("send")}>
            <Send className="size-4" />
            <span className="hidden sm:inline">{t("send")}</span>
          </Button>
        )}
      </form>
    </div>
  )
}
