"use client"

import ChatBubble from "@/components/chat/ChatBubble"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Link } from "@/i18n/routing"
import { api } from "@/lib/api"
import { cn } from "@/lib/utils"
import { canReplyFromCabinet, waitsForHuman } from "@/lib/waiting"
import {
  Bot,
  Globe,
  Hand,
  Instagram,
  Loader2,
  MessageCircle,
  MessageSquare,
  Search,
  Send,
} from "lucide-react"
import { useFormatter, useTranslations } from "next-intl"
import { useEffect, useMemo, useRef, useState } from "react"

type Item = {
  id: string
  contactName: string | null
  channel: string
  agentName: string
  status: string
  startedAt: string
  lastMessageAt: string
  lastMessage: string
  lastRole: string | null
  /** Последнее слово за оператором (см. lib/waiting). Нет у старого API. */
  lastOperator?: boolean
  messageCount: number
  /** «4 ч назад» — готовая подпись с сервера (см. conversations/page.tsx). */
  when: string
  /** Дата и время первого сообщения — тоже с сервера. */
  startedLabel: string
}

type TranscriptMessage = {
  id: string
  role: string
  text: string
  createdAt: string
  operator?: boolean
}

type Filter = "all" | "waiting" | "bot"

/** Platform names stay untranslated (they are brands); the two web-ish
 *  channels need a word, so they come from the locale. */
const CHANNEL_LABEL: Record<string, string> = {
  telegram: "Telegram",
  instagram: "Instagram",
  whatsapp: "WhatsApp",
}
const CHANNEL_ICON: Record<string, typeof Send> = {
  telegram: Send,
  instagram: Instagram,
  whatsapp: MessageCircle,
  widget: Globe,
  web: Globe,
}

/** Клавиши перехода по списку. j/k — привычка из почтовых клиентов; список и
 *  поле ответа стоят в разных колонках, так что с набором текста не спорят. */
const NEXT_KEYS = new Set(["ArrowDown", "j"])
const PREV_KEYS = new Set(["ArrowUp", "k"])

/**
 * Диалоги: список, переписка и карточка клиента в одной рамке.
 *
 * Клиент справа на зелёном, агент слева — как клиент видит чат у себя в
 * Telegram; тот же пузырь, что на лендинге. «Ждут вас» — диалоги, переданные
 * человеку, где человек ещё не ответил (lib/waiting): одного статуса handoff
 * мало, он остаётся и после ответа оператора.
 *
 * Относительное время и дата первого сообщения приходят готовыми подписями с
 * сервера: и мгновение «сейчас» одно, и языковые данные полные.
 */
export default function ConversationsInbox({
  items,
  initialOpenId,
}: {
  items: Item[]
  /** ?open=<id> — ссылка «Ответить» с панели ведёт сразу в нужный диалог. */
  initialOpenId?: string
}) {
  const t = useTranslations("conversationsB")
  const format = useFormatter()
  const [openId, setOpenId] = useState<string | null>(null)
  const [messages, setMessages] = useState<TranscriptMessage[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [statuses, setStatuses] = useState<Record<string, string>>({})
  const [draft, setDraft] = useState("")
  const [sending, setSending] = useState(false)
  const [query, setQuery] = useState("")
  const [filter, setFilter] = useState<Filter>("all")
  const threadRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const rowRefs = useRef<(HTMLButtonElement | null)[]>([])

  const statusOf = (c: Item) => statuses[c.id] ?? c.status
  const waitsForYou = (c: Item) => waitsForHuman({ ...c, status: statusOf(c) })

  // biome-ignore lint/correctness/useExhaustiveDependencies: statusOf/waitsForYou читают statuses
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return items.filter((c) => {
      if (filter === "waiting" && !waitsForYou(c)) return false
      if (filter === "bot" && statusOf(c) === "handoff") return false
      if (!q) return true
      // Только имя и ПОСЛЕДНЕЕ сообщение: переписка целиком в список не
      // приходит. Подсказка в поле (searchPh) обещает ровно это — раньше она
      // говорила «Имя или текст», и поиск по старой реплике молча ничего
      // не находил.
      return (
        (c.contactName ?? "").toLowerCase().includes(q) || c.lastMessage.toLowerCase().includes(q)
      )
    })
  }, [items, query, filter, statuses])
  const waitingCount = items.filter(waitsForYou).length

  // Переписка растёт вниз, а лента скроллится внутри себя: без этого
  // открытый диалог показывал самое СТАРОЕ сообщение, и последнее — то самое,
  // на которое надо отвечать — оставалось за нижней кромкой ленты.
  useEffect(() => {
    const el = scrollRef.current
    if (!el || messages.length === 0) return
    el.scrollTop = el.scrollHeight
  }, [messages])

  // biome-ignore lint/correctness/useExhaustiveDependencies: открыть один раз при заходе по ссылке
  useEffect(() => {
    if (initialOpenId && items.some((i) => i.id === initialOpenId)) void open(initialOpenId)
  }, [])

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
    const next = current === -1 ? 0 : (current + step + visible.length) % visible.length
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
  // песочнице живут только пока открыта страница, обратного адреса у них нет.
  // Раньше владелец узнавал об этом ПОСЛЕ того, как перехватил диалог и
  // напечатал ответ: бот к тому моменту уже замолчал, а сообщение так никуда
  // и не уходило — клиент оставался вообще без ответа.
  // "web" — канал песочницы: так его пишет API (modules/chat, POST /chat).
  const isSandbox = active?.channel === "web"
  const noOutbound = active ? !canReplyFromCabinet(active.channel) : false

  const channelLabel = (channel: string) => CHANNEL_LABEL[channel] ?? t(`channel_${channel}`)

  // Пустая средняя колонка занимает половину экрана — значит, обязана что-то
  // сообщать. «Последнее слово за клиентом» и есть очередь на ответ.
  const waiting = items.filter((c) => c.lastRole === "user")
  const oldestWaiting = waiting.reduce<Item | null>(
    (acc, c) => (!acc || new Date(c.lastMessageAt) < new Date(acc.lastMessageAt) ? c : acc),
    null,
  )

  const filters: { key: Filter; label: string }[] = [
    { key: "all", label: t("filterAll") },
    {
      key: "waiting",
      label: waitingCount > 0 ? `${t("filterWaiting")} · ${waitingCount}` : t("filterWaiting"),
    },
    { key: "bot", label: t("filterBot") },
  ]
  const ActiveIcon = active ? (CHANNEL_ICON[active.channel] ?? MessageSquare) : MessageSquare

  return (
    // Высота вьюпорта, а не высота содержимого: в мессенджерах поле ответа
    // всегда внизу. Все колонки скроллятся внутри себя.
    <div className="overflow-hidden rounded-[20px] border bg-card lg:grid lg:h-[calc(100dvh-14.25rem)] lg:min-h-[28rem] lg:grid-cols-[minmax(0,19rem)_minmax(0,1fr)] xl:grid-cols-[minmax(0,20rem)_minmax(0,1fr)_16.5rem]">
      {/* ── Список ── */}
      <div className="flex min-h-0 flex-col border-b lg:border-r lg:border-b-0">
        <div className="flex flex-col gap-2.5 p-4 pb-3">
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              id="inbox-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("searchPh")}
              aria-label={t("searchPh")}
              className="h-11 rounded-full pl-10"
            />
          </div>
          <fieldset
            aria-label={t("filterLabel")}
            className="min-w-0 flex gap-0.5 rounded-full border bg-background/60 p-1"
          >
            {filters.map((f) => (
              <button
                key={f.key}
                type="button"
                aria-pressed={filter === f.key}
                onClick={() => setFilter(f.key)}
                className={cn(
                  "h-9 flex-auto rounded-full px-3 text-[13px] font-bold whitespace-nowrap transition-colors",
                  filter === f.key
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {f.label}
              </button>
            ))}
          </fieldset>
        </div>

        {/* На телефоне список ограничен по высоте: иначе переписка уезжала
            под длинный список, и открытый диалог был не виден. */}
        <div
          onKeyDown={onListKeyDown}
          className="flex max-h-[55dvh] min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-2.5 pb-2.5 lg:max-h-none"
        >
          {visible.length === 0 && (
            <p className="px-3 py-8 text-center text-sm text-muted-foreground">
              {t("filterEmpty")}
            </p>
          )}
          {visible.map((c, i) => {
            const isOpen = c.id === openId
            const isHandoff = statusOf(c) === "handoff"
            const ChannelIcon = CHANNEL_ICON[c.channel] ?? MessageSquare
            return (
              <button
                key={c.id}
                type="button"
                ref={(el) => {
                  rowRefs.current[i] = el
                }}
                onClick={() => open(c.id)}
                aria-current={isOpen}
                className={cn(
                  "flex w-full flex-col gap-1 rounded-2xl px-3.5 py-3 text-left transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                  isOpen ? "bg-secondary" : "hover:bg-foreground/[0.04]",
                )}
              >
                <span className="flex items-baseline gap-2">
                  <span className="min-w-0 flex-1 truncate text-[15px] font-bold text-foreground">
                    {c.contactName ?? t("unknownContact")}
                  </span>
                  <span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
                    {c.when}
                  </span>
                </span>
                <span className="truncate text-sm text-foreground/75">{c.lastMessage}</span>
                <span className="flex items-center gap-2 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <ChannelIcon className="size-3.5" aria-hidden />
                    {channelLabel(c.channel)}
                  </span>
                  {isHandoff && (
                    <span className="inline-flex h-[22px] items-center gap-1.5 rounded-full bg-warning/12 px-2 text-[11px] font-bold text-warning">
                      <span className="size-1.5 rounded-full bg-warning" aria-hidden />
                      {t("statusHandoff")}
                    </span>
                  )}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {/* ── Переписка ── */}
      <div
        ref={threadRef}
        // На телефоне высота тоже ограничена: без неё поле ответа уезжало за
        // нижнюю кромку длинной переписки. dvh, а не vh — тот прыгает вместе с
        // адресной строкой мобильного браузера.
        className="flex h-[75dvh] min-h-[22rem] min-w-0 scroll-mt-4 flex-col lg:h-auto lg:min-h-0"
      >
        {!active ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
            <MessageSquare className="size-6 text-muted-foreground" strokeWidth={1.5} />
            {waiting.length > 0 ? (
              <>
                <p className="text-[15px] font-bold text-foreground">
                  {t("waiting", { count: waiting.length })}
                </p>
                {oldestWaiting && (
                  <p className="text-sm text-muted-foreground">
                    {t("waitingOldest", {
                      name: oldestWaiting.contactName ?? t("unknownContact"),
                      time: oldestWaiting.when,
                    })}
                  </p>
                )}
              </>
            ) : (
              <p className="text-[15px] text-foreground">{t("allAnswered")}</p>
            )}
            <p className="mt-3 text-sm text-muted-foreground">{t("openTranscript")}</p>
            <p className="text-xs text-muted-foreground/80">{t("keyboardHint")}</p>
          </div>
        ) : (
          <>
            <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b px-5 py-3.5">
              {/* min-w-40, а не просто min-w-0 flex-1: у flex-1 основа 0, и в
                  строке с переносом имя не заставляло бейдж с кнопкой уйти
                  вниз, а сжималось само — на телефоне до 3px, «В панели»
                  становилась столбиком по букве. Теперь, когда имени не
                  хватает 10rem, бейдж и кнопка переносятся одной группой. */}
              <div className="min-w-40 flex-1">
                <h3 className="truncate text-[17px] font-extrabold tracking-[-0.01em] text-foreground">
                  {active.contactName ?? t("unknownContact")}
                </h3>
                <p className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
                  <ActiveIcon className="size-3.5 shrink-0" aria-hidden />
                  <span className="truncate">{channelLabel(active.channel)}</span>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={cn(
                    "inline-flex h-[26px] items-center gap-1.5 rounded-full px-2.5 text-xs font-bold whitespace-nowrap",
                    humanInCharge ? "bg-warning/12 text-warning" : "bg-online-soft text-link",
                  )}
                >
                  <span
                    className={cn(
                      "size-1.5 rounded-full",
                      humanInCharge ? "bg-warning" : "bg-online",
                    )}
                    aria-hidden
                  />
                  {humanInCharge ? t("aiOff") : t("aiOn")}
                </span>
                {/* Песочнице и чату на сайте ответить некуда: исходящей
                    доставки у этих каналов нет. «Ответить самому» только
                    глушило бота — посетитель сайта получал «с вами общается
                    менеджер», а поле ввода так и оставалось закрытым: тупик.
                    «Вернуть боту» оставляем — диалог передаёт человеку и сам
                    бот (просьба клиента, пауза, лимит тарифа). */}
                {(!noOutbound || humanInCharge) && (
                  <Button variant="outline" size="sm" onClick={() => toggleAgent(humanInCharge)}>
                    {humanInCharge ? <Bot className="size-4" /> : <Hand className="size-4" />}
                    {humanInCharge ? t("resumeAi") : t("takeOver")}
                  </Button>
                )}
              </div>
              {noOutbound && (
                <p
                  className={cn(
                    "w-full text-xs leading-normal",
                    !isSandbox && humanInCharge ? "text-warning" : "text-muted-foreground",
                  )}
                >
                  {/* Диалог с сайта у человека: ответить в чат нельзя, но бот
                      попросил у посетителя контакт — дело владельца теперь
                      связаться самому и вернуть диалог боту. */}
                  {isSandbox
                    ? t("sandboxNote")
                    : humanInCharge
                      ? t("siteHandoffNote")
                      : t("noOutboundWarn")}
                </p>
              )}
            </div>

            <div
              ref={scrollRef}
              className="flex flex-1 flex-col gap-3.5 overflow-y-auto bg-background/50 px-5 py-5"
            >
              {/* Каркас, а не спиннер: он показывает, ЧТО грузится, и панель не
                  прыгает от пустоты сразу к тексту. */}
              {loading && (
                <output aria-busy="true" className="flex flex-col gap-3.5">
                  <Skeleton className="h-11 w-[55%] self-end rounded-2xl" />
                  <Skeleton className="h-16 w-[70%] rounded-2xl" />
                  <Skeleton className="h-11 w-[45%] self-end rounded-2xl" />
                </output>
              )}
              {error && <p className="text-sm font-medium text-destructive">{error}</p>}
              {messages.map((m) => {
                const time = format.dateTime(new Date(m.createdAt), {
                  hour: "2-digit",
                  minute: "2-digit",
                })
                return (
                  <ChatBubble
                    key={m.id}
                    from={m.role === "user" ? "customer" : "agent"}
                    size="sm"
                    meta={
                      m.role === "user"
                        ? time
                        : `${time} · ${m.operator ? t("operator") : t("you")}`
                    }
                  >
                    <span className="whitespace-pre-wrap">{m.text}</span>
                  </ChatBubble>
                )
              })}
            </div>

            <form onSubmit={sendReply} className="shrink-0 border-t px-5 py-4">
              {humanInCharge && !noOutbound && (
                <p className="mb-2.5 text-[13px] text-muted-foreground">{t("handoffHint")}</p>
              )}
              <div className="flex gap-2.5">
                <Input
                  id="inbox-reply"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  disabled={noOutbound}
                  placeholder={noOutbound ? t("noOutboundPh") : t("replyPh")}
                  aria-label={t("replyPh")}
                  className="flex-1 rounded-full border-[1.5px]"
                />
                {/* Подпись ниже sm скрыта — имя кнопке даёт aria-label. */}
                <Button
                  type="submit"
                  className="h-12"
                  disabled={sending || noOutbound || !draft.trim()}
                  aria-label={t("sendReply")}
                >
                  {sending ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Send className="size-4" />
                  )}
                  <span className="hidden sm:inline">{t("sendReply")}</span>
                </Button>
              </div>
            </form>
          </>
        )}
      </div>

      {/* ── Клиент ── */}
      {active && (
        <aside className="hidden min-h-0 flex-col gap-4 overflow-y-auto border-l p-5 xl:flex">
          <span className="text-xs font-bold tracking-[0.08em] text-muted-foreground uppercase">
            {t("contact")}
          </span>
          <dl className="flex flex-col gap-3.5">
            {(
              [
                [t("fieldName"), active.contactName ?? t("unknownContact")],
                [t("fieldChannel"), channelLabel(active.channel)],
                [t("fieldStarted"), active.startedLabel],
                [t("fieldAgent"), active.agentName],
                [t("fieldMessages"), String(active.messageCount)],
              ] as const
            ).map(([k, v]) => (
              <div key={k} className="flex flex-col gap-0.5">
                <dt className="text-xs text-muted-foreground">{k}</dt>
                <dd className="text-[15px] font-bold break-words text-foreground">{v}</dd>
              </div>
            ))}
          </dl>
          <Button asChild variant="outline" className="w-full">
            <Link href="/app/crm">{t("openCrm")}</Link>
          </Button>
        </aside>
      )}
    </div>
  )
}
