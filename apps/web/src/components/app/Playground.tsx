"use client"

import ChatBubble from "@/components/chat/ChatBubble"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Link } from "@/i18n/routing"
import { api } from "@/lib/api"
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
  wizard = false,
  className,
}: {
  agentId: string
  agentName: string
  embedded?: boolean
  /** Чек-лист: сразу задать вопрос по прайсу, не заставляя его придумывать. */
  askOnOpen?: boolean
  /** Открыта из мастера запуска: ссылки «что дальше» остаются в мастере. */
  wizard?: boolean
  className?: string
}) {
  const t = useTranslations("promptStudio")
  const [input, setInput] = useState("")
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  // Открыли из чек-листа — запоминаем на всё время жизни панели: ?ask=1 ниже
  // убирается из адреса, а плашка «что дальше» должна остаться под ответом.
  const [askedOnOpen] = useState(askOnOpen)
  const [historyLoaded, setHistoryLoaded] = useState(false)
  // С какого сообщения начинается вопрос из чек-листа: плашка — про ответ на
  // него, а не про восстановленную историю над ним.
  const [starterFrom, setStarterFrom] = useState<number | null>(null)

  const {
    messages,
    sendMessage,
    regenerate: regenerateLast,
    status,
    stop,
    error,
    setMessages,
  } = useChat<AgentUIMessage>({
    transport: new DefaultChatTransport({
      api: `${API_URL}/chat`,
      credentials: "include", // send better-auth session cookie to :3002
      body: { agentId },
    }),
  })

  const busy = status === "submitted" || status === "streaming"

  // Переписка переживает перезагрузку. Раньше после F5 песочница открывалась
  // пустой, хотя сервер продолжал тот же диалог: проверка оставалась только в
  // «Диалогах», а модель теряла контекст, который владелец видел минуту назад.
  // Не удалось загрузить — просто пустая песочница, как раньше.
  // biome-ignore lint/correctness/useExhaustiveDependencies: история — один раз на агента (панель ключуется по agentId)
  useEffect(() => {
    let cancelled = false
    api.chat.history
      .get({ query: { agentId } })
      .then(({ data }) => {
        if (cancelled || !data || !("messages" in data)) return
        // Владелец мог успеть написать, пока история грузилась, — не затираем.
        setMessages((cur) => (cur.length === 0 ? (data.messages as AgentUIMessage[]) : cur))
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setHistoryLoaded(true)
      })
    return () => {
      cancelled = true
    }
  }, [agentId])

  // Строгий режим React v18+ монтирует эффект дважды (dev), а на медленных
  // устройствах второй mount может прийти позже 4-секундного sessionStorage-
  // окна, и вопрос улетит дважды — клиент видит «402» или дубль-сообщение.
  // useRef «fired» гарантирует один вызов независимо от повторных mount-ов.
  // Вопрос уходит после загрузки истории: иначе она легла бы поверх него.
  const fired = useRef(false)
  // biome-ignore lint/correctness/useExhaustiveDependencies: один вопрос на открытие ?ask=1
  useEffect(() => {
    if (!askedOnOpen || !historyLoaded || fired.current) return
    fired.current = true
    setStarterFrom(messages.length)
    sendMessage({ text: t("starterQuestion") })
    // ?ask=1 — одноразовая команда. Оставшись в адресе, она молча задавала
    // вопрос заново при каждой перезагрузке и при возврате «назад»: новый
    // платный ответ и новое сообщение в «Диалогах». replaceState, а не
    // router.replace: тот перерисовал бы страницу на сервере без ask.
    const url = new URL(window.location.href)
    if (url.searchParams.has("ask")) {
      url.searchParams.delete("ask")
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash)
    }
  }, [askedOnOpen, historyLoaded])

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
   *  сравнивать. regenerate() из useChat срезает последний ответ и шлёт тот
   *  же вопрос с trigger "regenerate-message" — по нему API не записывает
   *  вопрос второй раз. Раньше вопрос отправлялся как новое сообщение, и в
   *  «Диалогах» он стоял дважды подряд. */
  function regenerate() {
    if (busy || !messages.some((m) => m.role === "user")) return
    void regenerateLast().catch(() => {})
  }

  const lastAgentIdx = messages.findLastIndex((m) => m.role !== "user")
  const lastAgent = lastAgentIdx >= 0 ? messages[lastAgentIdx] : undefined
  const lastAgentText = lastAgent ? textOf(lastAgent) : ""
  const lastAgentGrounded =
    (lastAgent?.metadata as { grounded?: boolean } | undefined)?.grounded === true

  return (
    <div
      className={cn(
        "flex flex-col gap-4 rounded-[20px] border bg-card p-5",
        // Отдельная страница: на телефоне высоту задаёт страница (flex-1 в её
        // колонке высотой в экран), с планшета — фиксированные 640px. На
        // низком экране (телефон боком) ужимаются отступы, иначе поле ввода
        // не помещается над нижней панелью. Основа 0px, а не 0% (flex-1): у
        // колонки страницы только min-height, процент от неё не определён и
        // считался по содержимому — длинная переписка (а после F5 история
        // восстанавливается сразу) растягивала страницу, и поле ввода уезжало
        // за нижний край. С 0px высоту держит страница, листается лента.
        embedded
          ? "h-[560px] lg:h-[calc(100dvh-15rem)] lg:max-h-[760px]"
          : "min-h-[20rem] flex-[1_1_0px] md:h-[640px] md:flex-none [@media(max-height:500px)]:min-h-[10rem] [@media(max-height:500px)]:gap-2 [@media(max-height:500px)]:p-3",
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

      {/* «Это ответ по вашему прайсу» — только если под вопрос нашлись
          фрагменты базы знаний (флаг grounded от API). Раньше подпись стояла
          под любым ответом: пока файл ещё читался, агент говорил «уточню у
          коллеги», а под этим было написано «ответ по вашему прайсу». */}
      {starterFrom !== null && lastAgentIdx > starterFrom && !busy && lastAgentText && (
        <div
          className={cn(
            "flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl px-4 py-3",
            lastAgentGrounded ? "bg-online-soft" : "bg-accent/60",
          )}
        >
          <p className="min-w-0 flex-1 text-[15px] leading-normal text-foreground">
            {lastAgentGrounded ? t("afterAsk") : t("afterAskNoKnowledge")}
          </p>
          {lastAgentGrounded ? (
            <Button asChild>
              <Link href={wizard ? "/app/integrations?from=onboarding" : "/app/integrations"}>
                {t("afterAskCta")}
                <Send className="size-4" />
              </Link>
            </Button>
          ) : (
            <Button asChild variant="outline">
              <Link href={wizard ? "/app/knowledge?from=onboarding" : "/app/knowledge"}>
                {t("afterAskKnowledgeCta")}
              </Link>
            </Button>
          )}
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
