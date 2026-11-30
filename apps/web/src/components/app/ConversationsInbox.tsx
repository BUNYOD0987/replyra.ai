"use client"

import ReplyTemplates from "@/components/app/ReplyTemplates"
import { useReportWaitingCount } from "@/components/app/WaitingCount"
import ChatBubble from "@/components/chat/ChatBubble"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { Link } from "@/i18n/routing"
import { api } from "@/lib/api"
import { INBOX_MAX, INBOX_PAGE } from "@/lib/inbox-window"
import { REPLY_MAX, insertTemplate } from "@/lib/reply-templates"
import { cn } from "@/lib/utils"
import { canReplyFromCabinet, waitsForHuman } from "@/lib/waiting"
import {
  BellPlus,
  Bot,
  CheckCheck,
  Globe,
  Hand,
  Instagram,
  Loader2,
  MessageCircle,
  MessageSquare,
  RotateCcw,
  Search,
  Send,
  Tag,
  X,
} from "lucide-react"
import { useFormatter, useLocale, useTranslations } from "next-intl"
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
  /** Владелец закрыл диалог, и после этого в нём не писали. Нет у старого API. */
  closed?: boolean
  messageCount: number
  /** «4 ч назад» — готовая подпись с сервера (см. lib/inbox-data.ts). */
  when: string
  /** Дата и время первого сообщения — тоже с сервера. */
  startedLabel: string
  /** Теги через запятую («доставка, возврат»). */
  tags: string
  /** Оценка клиента: 1 — 👍, -1 — 👎, null — не оценивал. */
  csat: number | null
}

type TranscriptMessage = {
  id: string
  role: string
  text: string
  createdAt: string
  operator?: boolean
}

type Filter = "all" | "waiting" | "bot" | "closed"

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

/** Раз в 10 с — в пределах того, что оператор ждёт от «живого» инбокса. */
const REFRESH_MS = 10_000

type InboxList = { items: Item[]; hasMore: boolean; size: number }

/** Время в мс. Eden-клиент отдаёт даты из ответа API объектом Date, а список
 *  с сервера страницы — строкой ISO; сравнивать их напрямую нельзя. */
const timeOf = (v: string | Date) => new Date(v).getTime()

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
 *
 * Список обновляется сам: раньше новое сообщение клиента было видно только
 * после F5, и оператор, перехвативший диалог, не видел ответа клиента. Раз в
 * 10 с, пока вкладка видна, окно перечитывается из conversations/feed (там же,
 * почему не router.refresh), открытая переписка дочитывается тихо — без
 * каркаса и без сброса прокрутки.
 */
type ReminderRow = {
  id: string
  conversationId: string
  text: string
  sendAt: string
  status: string
  sentAt: string | null
  repeat: string | null
}

/** Дата-время для datetime-local в местной зоне (секунды не нужны). */
function toLocalInput(iso: string): string {
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export default function ConversationsInbox({
  items: initialItems,
  hasMore: initialHasMore = false,
  windowSize = INBOX_PAGE,
  initialOpenId,
  empty,
}: {
  items: Item[]
  /** За окном есть ещё диалоги — показать кнопку «Показать ещё». */
  hasMore?: boolean
  /** Сколько диалогов в окне (?more=) — столько же перечитывает автообновление. */
  windowSize?: number
  /** ?open=<id> — ссылка «Ответить» с панели ведёт сразу в нужный диалог. */
  initialOpenId?: string
  /** Что показать, пока диалогов нет вовсе. */
  empty?: React.ReactNode
}) {
  const t = useTranslations("conversationsB")
  const format = useFormatter()
  const locale = useLocale()
  const reportWaiting = useReportWaitingCount()
  const [openId, setOpenId] = useState<string | null>(null)
  const [messages, setMessages] = useState<TranscriptMessage[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [statuses, setStatuses] = useState<Record<string, string>>({})
  /** Только что закрытые и возвращённые — до того, как список перечитается. */
  const [closedMap, setClosedMap] = useState<Record<string, boolean>>({})
  const [draft, setDraft] = useState("")
  const [sending, setSending] = useState(false)
  /** Теги открытого диалога: правятся в панели «Клиент». */
  const [tagsDraft, setTagsDraft] = useState("")
  const [tagsSaving, setTagsSaving] = useState(false)
  /** Активные напоминания открытого диалога (GET /reminders, фильтр тут). */
  const [reminders, setReminders] = useState<ReminderRow[] | null>(null)
  const [reminderOpen, setReminderOpen] = useState(false)
  const [reminderText, setReminderText] = useState("")
  const [reminderAt, setReminderAt] = useState("")
  const [reminderRepeat, setReminderRepeat] = useState("")
  const [reminderSaving, setReminderSaving] = useState(false)
  const replyRef = useRef<HTMLTextAreaElement>(null)
  const composerRef = useRef<HTMLFormElement>(null)

  /**
   * Поле ответа многострочное и растёт вместе с текстом. На телефоне страница
   * при этом удлиняется вниз, и кнопки «Шаблоны» и «Отправить» уезжали под
   * нижнюю панель навигации — нажатие попадало в «Панель». После каждого
   * изменения текста подтягиваем форму целиком над панель; block: "nearest"
   * ничего не двигает, если форма и так видна.
   */
  function keepComposerVisible() {
    requestAnimationFrame(() => composerRef.current?.scrollIntoView({ block: "nearest" }))
  }
  const [query, setQuery] = useState("")
  const [filter, setFilter] = useState<Filter>("all")
  const [loadingMore, setLoadingMore] = useState(false)
  const threadRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const rowRefs = useRef<(HTMLButtonElement | null)[]>([])
  /** Какой диалог открыт сейчас — ответ на запрос, отправленный для другого, не нужен. */
  const openIdRef = useRef<string | null>(null)
  /** lastMessageAt открытой переписки в момент загрузки (мс) — чтобы знать, что она устарела. */
  const loadedAtRef = useRef<number | null>(null)
  /** Прокручивать ли ленту вниз после обновления сообщений. */
  const stickRef = useRef(true)
  /** Номер последнего запроса списка: ответ на более ранний уже устарел. */
  const listSeq = useRef(0)
  const listBusy = useRef(false)

  const [list, setList] = useState<InboxList>({
    items: initialItems,
    hasMore: initialHasMore,
    size: windowSize,
  })
  // Страница перерисована сервером (F5 не нужен — например, «Повторить») —
  // её данные свежее наших.
  const [seenInitial, setSeenInitial] = useState(initialItems)
  if (seenInitial !== initialItems) {
    setSeenInitial(initialItems)
    setList({ items: initialItems, hasMore: initialHasMore, size: windowSize })
    setStatuses({})
  }
  const { items, hasMore } = list

  /**
   * Перечитать окно. Свежий список главнее локальных пометок статуса: они
   * нужны, только пока список старый, — иначе диалог, который вернули боту в
   * другой вкладке или сценарием, так и оставался бы здесь «Отвечаете вы».
   * `force` — после своего действия: ответ опроса, ушедшего раньше, отбрасывается.
   */
  async function reloadList(size: number, force = false): Promise<boolean> {
    if (listBusy.current && !force) return false
    const seq = ++listSeq.current
    listBusy.current = true
    try {
      const res = await fetch(`/${locale}/app/conversations/feed?more=${size}`, {
        cache: "no-store",
      })
      // Сессия кончилась — proxy отвечает переходом на вход (HTML): молчим,
      // страница сама уведёт на вход при следующем переходе.
      if (!res.ok || !res.headers.get("content-type")?.includes("application/json")) return false
      const data = (await res.json()) as { items: Item[]; hasMore: boolean }
      if (seq !== listSeq.current || !Array.isArray(data.items)) return false
      setList({ items: data.items, hasMore: data.hasMore, size })
      setStatuses({})
      return true
    } catch {
      return false
    } finally {
      if (seq === listSeq.current) listBusy.current = false
    }
  }

  // Опрос, пока вкладка видна; вернулся человек на вкладку — сразу.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reloadList читает свежий размер окна
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null
    const tick = () => void reloadList(list.size)
    const stop = () => {
      if (timer) clearInterval(timer)
      timer = null
    }
    const onVisibility = () => {
      stop()
      if (document.hidden) return
      tick()
      timer = setInterval(tick, REFRESH_MS)
    }
    if (!document.hidden) timer = setInterval(tick, REFRESH_MS)
    document.addEventListener("visibilitychange", onVisibility)
    return () => {
      stop()
      document.removeEventListener("visibilitychange", onVisibility)
    }
  }, [list.size, locale])

  const statusOf = (c: Item) => statuses[c.id] ?? c.status
  // Закрытые живут в своей вкладке и в остальных не показываются: решённый
  // вопрос не должен стоять в общем списке рядом с теми, кто ждёт.
  const closedOf = (c: Item) => closedMap[c.id] ?? c.closed ?? false
  const waitsForYou = (c: Item) => waitsForHuman({ ...c, status: statusOf(c) })

  // biome-ignore lint/correctness/useExhaustiveDependencies: statusOf/waitsForYou/closedOf читают statuses и closedMap
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return items.filter((c) => {
      if (closedOf(c) !== (filter === "closed")) return false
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
  }, [items, query, filter, statuses, closedMap])
  const waitingCount = items.filter((c) => !closedOf(c) && waitsForYou(c)).length

  // Бейдж в меню и счётчик во вкладке — то же число, что у фильтра «Ждут вас».
  useEffect(() => {
    reportWaiting?.(waitingCount)
  }, [reportWaiting, waitingCount])

  // Переписка растёт вниз, а лента скроллится внутри себя: без этого
  // открытый диалог показывал самое СТАРОЕ сообщение, и последнее — то самое,
  // на которое надо отвечать — оставалось за нижней кромкой ленты.
  // При тихом обновлении ленту вниз не тянем, если оператор отлистал выше —
  // читать историю, пока каждые 10 с его уносит к концу, невозможно.
  useEffect(() => {
    const el = scrollRef.current
    if (!el || messages.length === 0 || !stickRef.current) return
    el.scrollTop = el.scrollHeight
  }, [messages])

  // biome-ignore lint/correctness/useExhaustiveDependencies: открыть один раз при заходе по ссылке
  useEffect(() => {
    if (initialOpenId && items.some((i) => i.id === initialOpenId)) void open(initialOpenId)
  }, [])

  async function open(id: string) {
    openIdRef.current = id
    loadedAtRef.current = null
    stickRef.current = true
    setOpenId(id)
    setMessages([])
    setError("")
    setLoading(true)
    setTagsDraft(items.find((c) => c.id === id)?.tags ?? "")
    setReminders(null)
    void loadReminders(id)
    // Ниже lg список и переписка стоят колонкой: открытая переписка оказывается
    // за нижней кромкой экрана, и тап по диалогу выглядит как «ничего не произошло».
    if (window.matchMedia("(max-width: 1023.98px)").matches) {
      requestAnimationFrame(() =>
        threadRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }),
      )
    }
    try {
      const { data, error: reqError } = await api.conversations({ id }).get()
      if (openIdRef.current !== id) return
      // The 404 branch shares the success type here, so narrow on the payload
      // rather than trusting the absence of `error`.
      if (reqError || !data || !("messages" in data)) {
        setError(t("notFound"))
        return
      }
      loadedAtRef.current = timeOf(data.conversation.lastMessageAt)
      setMessages(data.messages)
      setStatuses((prev) => ({ ...prev, [id]: data.conversation.status }))
    } finally {
      if (openIdRef.current === id) setLoading(false)
    }
  }

  /** Дочитать открытую переписку без каркаса: список сообщил, что в ней новое. */
  async function refreshOpen(id: string) {
    const { data } = await api.conversations({ id }).get()
    if (openIdRef.current !== id || !data || !("messages" in data)) return
    loadedAtRef.current = timeOf(data.conversation.lastMessageAt)
    const el = scrollRef.current
    stickRef.current = !el || el.scrollHeight - el.scrollTop - el.clientHeight < 80
    setMessages(data.messages)
  }

  const active = items.find((i) => i.id === openId)

  // Автообновление принесло диалог с новым сообщением — дочитываем открытую
  // переписку. Раньше ответ клиента появлялся только после F5.
  // biome-ignore lint/correctness/useExhaustiveDependencies: повод — только смена lastMessageAt
  useEffect(() => {
    if (!active || loading || loadedAtRef.current === null) return
    // «Позже», а не «не равно»: список бывает старше только что загруженной
    // переписки, и это не повод её перечитывать.
    if (timeOf(active.lastMessageAt) > loadedAtRef.current) void refreshOpen(active.id)
  }, [active?.id, active?.lastMessageAt, loading])

  /** «Показать ещё»: окно растёт на страницу, адрес помнит его размер —
   *  автообновление и F5 перечитывают ровно столько же. */
  async function loadMore() {
    const size = Math.min(list.size + INBOX_PAGE, INBOX_MAX)
    setLoadingMore(true)
    try {
      if (!(await reloadList(size, true))) return
      const url = new URL(window.location.href)
      url.searchParams.set("more", String(size))
      window.history.replaceState(null, "", url)
    } finally {
      setLoadingMore(false)
    }
  }

  /** Стрелки и j/k водят фокус по строкам, Enter открывает нативно (это
   *  кнопки), Esc закрывает переписку. Без этого «keyboard-first» оставался
   *  видимой рамкой фокуса, но не навигацией. */
  function onListKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Escape") {
      openIdRef.current = null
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
      // Список и счётчики — сразу, не дожидаясь очередного автообновления.
      void reloadList(list.size, true)
    } finally {
      setSending(false)
    }
  }

  async function toggleAgent(enabled: boolean) {
    if (!openId) return
    setError("")
    const { data } = await api.conversations({ id: openId }).agent.post({ enabled })
    if (data && "status" in data) {
      setStatuses((prev) => ({ ...prev, [openId]: data.status }))
      void reloadList(list.size, true)
    }
  }
  /** «Вопрос решён» и обратно. Закрытие заодно возвращает диалог боту (API). */
  async function setClosed(closed: boolean) {
    if (!openId) return
    setError("")
    try {
      const { data, error: reqError } = await api
        .conversations({ id: openId })
        .closed.post({ closed })
      if (reqError || !data || !("closed" in data)) {
        setError(t("errClose"))
        return
      }
      setClosedMap((prev) => ({ ...prev, [openId]: data.closed }))
      setStatuses((prev) => ({ ...prev, [openId]: data.status }))
      void reloadList(list.size, true)
    } catch {
      setError(t("errClose"))
    }
  }
  /** Активные напоминания открытого диалога. */
  async function loadReminders(convId: string) {
    const { data } = await api.reminders.get()
    if (openIdRef.current !== convId) return
    setReminders(Array.isArray(data) ? (data as ReminderRow[]) : [])
  }

  function resetReminderForm() {
    setReminderOpen(false)
    setReminderText("")
    setReminderAt("")
    setReminderRepeat("")
  }

  async function saveTags() {
    if (!openId || tagsSaving) return
    setTagsSaving(true)
    try {
      const { data } = await api.conversations({ id: openId }).tags.post({ tags: tagsDraft })
      if (data && "tags" in data) {
        const saved = String(data.tags)
        setList((prev) => ({
          ...prev,
          items: prev.items.map((c) => (c.id === openId ? { ...c, tags: saved } : c)),
        }))
      }
    } finally {
      setTagsSaving(false)
    }
  }

  async function createReminder() {
    if (!openId || reminderSaving || !reminderText.trim() || !reminderAt) return
    setReminderSaving(true)
    try {
      // datetime-local приходит без зоны — это местное время владельца.
      const { data, error: reqError } = await api.reminders.post({
        conversationId: openId,
        text: reminderText.trim(),
        sendAt: new Date(reminderAt).toISOString(),
        repeat:
          reminderRepeat === "daily" || reminderRepeat === "weekly" || reminderRepeat === "monthly"
            ? reminderRepeat
            : undefined,
      })
      if (!reqError && data && "id" in data) {
        resetReminderForm()
        await loadReminders(openId)
      }
    } finally {
      setReminderSaving(false)
    }
  }

  async function cancelReminder(id: string) {
    await api.reminders({ id }).delete()
    if (openId) await loadReminders(openId)
  }

  const activeClosed = active ? closedOf(active) : false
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
    { key: "closed", label: t("filterClosed") },
  ]
  const ActiveIcon = active ? (CHANNEL_ICON[active.channel] ?? MessageSquare) : MessageSquare

  // Диалогов пока нет: пустое состояние страницы, но опрос уже идёт — первый
  // диалог нового кабинета появится без F5.
  if (items.length === 0 && empty) return <>{empty}</>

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
            <p className="px-3 py-8 text-center text-sm leading-normal text-muted-foreground">
              {/* Пустая вкладка «Закрытые» объясняет, как диалог сюда попадает:
                  «ничего не найдено» читалось бы как поломка. */}
              {filter === "closed" && !query.trim() ? t("closedEmpty") : t("filterEmpty")}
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
                  {c.csat === 1 && (
                    <span aria-label={t("csatUp")} title={t("csatUp")}>
                      👍
                    </span>
                  )}
                  {c.csat === -1 && (
                    <span aria-label={t("csatDown")} title={t("csatDown")}>
                      👎
                    </span>
                  )}
                  {c.tags
                    .split(",")
                    .filter(Boolean)
                    .slice(0, 2)
                    .map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex h-[22px] max-w-24 items-center truncate rounded-full bg-muted px-2 text-[11px] font-semibold text-muted-foreground"
                      >
                        {tag.trim()}
                      </span>
                    ))}
                </span>
              </button>
            )
          })}
          {/* Кнопка и при поиске: он идёт по загруженным диалогам, и нужный
              может оказаться в следующей странице. */}
          {hasMore && list.size < INBOX_MAX && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mx-auto my-2 shrink-0"
              onClick={loadMore}
              disabled={loadingMore}
              aria-busy={loadingMore}
            >
              {loadingMore && <Loader2 className="size-4 animate-spin" aria-hidden />}
              {t("loadMore")}
            </Button>
          )}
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
                {(!noOutbound || humanInCharge) && !activeClosed && (
                  <Button variant="outline" size="sm" onClick={() => toggleAgent(humanInCharge)}>
                    {humanInCharge ? <Bot className="size-4" /> : <Hand className="size-4" />}
                    {humanInCharge ? t("resumeAi") : t("takeOver")}
                  </Button>
                )}
                {/* «Закрыть» — вопрос решён: диалог уходит во вкладку «Закрытые»
                    и сам вернётся, если клиент напишет снова. */}
                {activeClosed ? (
                  <>
                    <span className="inline-flex h-[26px] items-center rounded-full bg-secondary px-2.5 text-xs font-bold whitespace-nowrap text-foreground/75">
                      {t("closedBadge")}
                    </span>
                    <Button variant="outline" size="sm" onClick={() => setClosed(false)}>
                      <RotateCcw className="size-4" />
                      {t("reopen")}
                    </Button>
                  </>
                ) : (
                  <Button variant="ghost" size="sm" onClick={() => setClosed(true)}>
                    <CheckCheck className="size-4" />
                    {t("close")}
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

            {/* Лента прокручивается сама по себе, поэтому должна принимать
                фокус: иначе без мыши и тачпада старые сообщения не прочитать
                (WCAG 2.1.1). role="log" — это переписка, новое дописывается в
                конец. */}
            <div
              ref={scrollRef}
              role="log"
              // biome-ignore lint/a11y/noNoninteractiveTabindex: прокручиваемой области нужен фокус с клавиатуры
              tabIndex={0}
              aria-label={t("transcriptLabel")}
              className="flex flex-1 flex-col gap-3.5 overflow-y-auto bg-background/50 px-5 py-5 focus-visible:outline-offset-[-2px]"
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

            {/* scroll-mb — высота нижней панели телефона: по нему форма
                подтягивается НАД панель, когда поле ответа растёт (см.
                keepComposerVisible). На планшете и шире панели нет — ноль. */}
            <form
              ref={composerRef}
              onSubmit={sendReply}
              className="shrink-0 scroll-mb-[calc(var(--app-bottom-nav)_+_0.75rem)] border-t px-5 py-4"
            >
              {humanInCharge && !noOutbound && (
                <p className="mb-2.5 text-[13px] text-muted-foreground">{t("handoffHint")}</p>
              )}
              <div className="flex items-end gap-2.5">
                <ReplyTemplates
                  draft={draft}
                  disabled={noOutbound}
                  onPick={(text) => {
                    setDraft((cur) => insertTemplate(cur, text))
                    keepComposerVisible()
                  }}
                  // Курсор — в поле: шаблон обычно дописывают именем клиента.
                  onPicked={() => replyRef.current?.focus()}
                />
                {/* Поле многострочное: шаблон с адресом и часами в две строки в
                    однострочном поле склеивался бы в одну. Enter по-прежнему
                    отправляет, Shift+Enter — новая строка. */}
                <Textarea
                  ref={replyRef}
                  id="inbox-reply"
                  value={draft}
                  onChange={(e) => {
                    setDraft(e.target.value)
                    keepComposerVisible()
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault()
                      e.currentTarget.form?.requestSubmit()
                    }
                  }}
                  rows={1}
                  maxLength={REPLY_MAX}
                  disabled={noOutbound}
                  placeholder={noOutbound ? t("noOutboundPh") : t("replyPh")}
                  aria-label={t("replyPh")}
                  // На телефоне поле ниже: при ширине в полэкрана пара
                  // предложений — уже шесть строк, и переписка над ним пропадала.
                  className="max-h-28 min-h-12 flex-1 resize-none rounded-[24px] border-[1.5px] py-2.5 sm:max-h-40"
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
          {/* Оценка клиента (👍/👎 после ответа агента в Telegram). */}
          {active.csat !== null && active.csat !== undefined ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <span>{t("csatLabel")}</span>
              <span className="text-base">{active.csat === 1 ? "👍" : "👎"}</span>
            </div>
          ) : null}

          {/* Теги: темы диалога, кабинет фильтрует, агент ставит сам. */}
          <div className="flex flex-col gap-2">
            <span className="flex items-center gap-1.5 text-xs font-bold tracking-[0.08em] text-muted-foreground uppercase">
              <Tag className="size-3.5" aria-hidden />
              {t("tagsLabel")}
            </span>
            {active.tags
              .split(",")
              .filter(Boolean)
              .map((tag) => (
                <span
                  key={tag}
                  className="inline-flex w-fit items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground"
                >
                  {tag.trim()}
                  <button
                    type="button"
                    aria-label={`${t("tagsRemove")}: ${tag}`}
                    onClick={() => {
                      const next = active.tags
                        .split(",")
                        .map((x) => x.trim())
                        .filter((x) => x && x !== tag.trim())
                        .join(", ")
                      setTagsDraft(next)
                      void (async () => {
                        const { data } = await api.conversations({ id: active.id }).tags.post({
                          tags: next,
                        })
                        if (data && "tags" in data) {
                          const saved = String(data.tags)
                          setList((prev) => ({
                            ...prev,
                            items: prev.items.map((c) =>
                              c.id === active.id ? { ...c, tags: saved } : c,
                            ),
                          }))
                        }
                      })()
                    }}
                    className="text-muted-foreground/60 transition-colors hover:text-foreground"
                  >
                    <X className="size-3" aria-hidden />
                  </button>
                </span>
              ))}
            <div className="flex gap-2">
              <Input
                value={tagsDraft}
                onChange={(e) => setTagsDraft(e.target.value)}
                placeholder={t("tagsPlaceholder")}
                className="h-9 flex-1"
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return
                  e.preventDefault()
                  void saveTags()
                }}
              />
              <Button
                variant="outline"
                size="sm"
                className="h-9"
                onClick={() => void saveTags()}
                disabled={tagsSaving}
                aria-label={t("tagsSave")}
              >
                {tagsSaving ? <Loader2 className="size-4 animate-spin" /> : t("tagsSave")}
              </Button>
            </div>
          </div>

          {/* Напоминания: отложенное сообщение клиенту от агента. */}
          <div className="flex flex-col gap-2">
            <span className="flex items-center gap-1.5 text-xs font-bold tracking-[0.08em] text-muted-foreground uppercase">
              <BellPlus className="size-3.5" aria-hidden />
              {t("remindersLabel")}
            </span>
            {(reminders ?? [])
              .filter((r) => r.conversationId === active.id)
              .map((r) => (
                <div
                  key={r.id}
                  className="flex items-start justify-between gap-2 rounded-xl border bg-background/60 px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-foreground">
                      {r.repeat === "daily"
                        ? `🔁 ${r.text}`
                        : r.repeat === "weekly"
                          ? `🗓 ${r.text}`
                          : r.text}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {r.status === "pending"
                        ? format.dateTime(new Date(r.sendAt), {
                            day: "numeric",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                          })
                        : t("reminderSent")}
                    </p>
                  </div>
                  {r.status === "pending" ? (
                    <button
                      type="button"
                      aria-label={t("reminderCancel")}
                      onClick={() => void cancelReminder(r.id)}
                      className="text-muted-foreground/60 transition-colors hover:text-destructive"
                    >
                      <X className="size-4" aria-hidden />
                    </button>
                  ) : null}
                </div>
              ))}
            {reminderOpen ? (
              <div className="flex flex-col gap-2 rounded-xl border bg-background/60 p-3">
                <Textarea
                  value={reminderText}
                  onChange={(e) => setReminderText(e.target.value)}
                  rows={2}
                  maxLength={2000}
                  placeholder={t("reminderTextPlaceholder")}
                  className="min-h-0"
                />
                <Input
                  type="datetime-local"
                  value={reminderAt}
                  onChange={(e) => setReminderAt(e.target.value)}
                  className="h-9"
                />
                <select
                  value={reminderRepeat}
                  onChange={(e) => setReminderRepeat(e.target.value)}
                  className="h-9 rounded-md border border-input bg-card px-2 text-sm text-foreground"
                  aria-label={t("reminderRepeat")}
                >
                  <option value="">{t("reminderRepeatNone")}</option>
                  <option value="daily">{t("reminderRepeatDaily")}</option>
                  <option value="weekly">{t("reminderRepeatWeekly")}</option>
                  <option value="monthly">{t("reminderRepeatMonthly")}</option>
                </select>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-9 flex-1"
                    onClick={resetReminderForm}
                  >
                    {t("reminderCancel")}
                  </Button>
                  <Button
                    size="sm"
                    className="h-9 flex-1"
                    onClick={() => void createReminder()}
                    disabled={reminderSaving || !reminderText.trim() || !reminderAt}
                  >
                    {reminderSaving ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      t("reminderSave")
                    )}
                  </Button>
                </div>
              </div>
            ) : (
              <Button
                variant="outline"
                className="w-full"
                onClick={() => {
                  setReminderAt(toLocalInput(new Date(Date.now() + 3600_000).toISOString()))
                  setReminderOpen(true)
                }}
              >
                <BellPlus className="size-4" aria-hidden />
                {t("reminderNew")}
              </Button>
            )}
          </div>

          <Button asChild variant="outline" className="w-full">
            <Link href="/app/crm">{t("openCrm")}</Link>
          </Button>
        </aside>
      )}
    </div>
  )
}
