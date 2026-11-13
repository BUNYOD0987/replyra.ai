"use client"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { useRouter } from "@/i18n/routing"
import { api } from "@/lib/api"
import {
  SEARCH_DEBOUNCE_MS,
  SEARCH_MIN,
  SEARCH_PAGES,
  filterPages,
  isSearchShortcut,
  moveIndex,
} from "@/lib/search"
import { cn } from "@/lib/utils"
import {
  BookOpen,
  Bot,
  CornerDownLeft,
  LayoutGrid,
  Loader2,
  MessageSquareText,
  Search,
  ShoppingBag,
} from "lucide-react"
import { useTranslations } from "next-intl"
import { useEffect, useMemo, useRef, useState } from "react"

type Found = {
  agents: { id: string; name: string }[]
  conversations: { id: string; name: string | null; channel: string }[]
  orders: { id: string; customer: string | null; items: string }[]
  knowledge: { id: string; name: string }[]
}

type Item = {
  key: string
  group: string
  label: string
  hint?: string
  href: string
  Icon: typeof Bot
}

/**
 * Поиск по кабинету: ⌘K (Ctrl+K) или кнопка в верхней полосе.
 *
 * Сразу показывает разделы кабинета — как быстрый переход с клавиатуры; с
 * двух символов добавляет найденное на сервере: клиентов по имени, агентов,
 * заказы и источники базы знаний. По переписке не ищет — об этом честно
 * говорит подсказка в поле.
 */
export default function CommandPalette() {
  const t = useTranslations("topbar.search")
  const ts = useTranslations("sidebar")
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [found, setFound] = useState<Found | null>(null)
  const [loading, setLoading] = useState(false)
  const [active, setActive] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)
  /** Номер последнего запроса: ответ на устаревший запрос не затирает свежий. */
  const seq = useRef(0)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isSearchShortcut(e)) return
      e.preventDefault()
      setOpen((v) => !v)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  // Каждое открытие — с чистого листа: вчерашний запрос в поле только мешает.
  useEffect(() => {
    if (!open) return
    setQuery("")
    setFound(null)
    setActive(0)
  }, [open])

  useEffect(() => {
    const q = query.trim()
    if (q.length < SEARCH_MIN) {
      seq.current++
      setFound(null)
      setLoading(false)
      return
    }
    const mine = ++seq.current
    setLoading(true)
    const timer = setTimeout(async () => {
      try {
        const { data } = await api.search.get({ query: { q } })
        if (mine !== seq.current) return
        setFound(data && "agents" in data ? data : null)
      } catch {
        if (mine === seq.current) setFound(null)
      } finally {
        if (mine === seq.current) setLoading(false)
      }
    }, SEARCH_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [query])

  const items = useMemo<Item[]>(() => {
    const pages = filterPages(
      SEARCH_PAGES.map((p) => ({ ...p, label: ts(p.key) })),
      query,
    ).map((p) => ({
      key: `page:${p.key}`,
      group: t("groupPages"),
      label: p.label,
      href: p.href,
      Icon: LayoutGrid,
    }))
    if (!found) return pages
    return [
      ...found.conversations.map((c) => ({
        key: `conv:${c.id}`,
        group: t("groupConversations"),
        label: c.name ?? t("noName"),
        href: `/app/conversations?open=${c.id}`,
        Icon: MessageSquareText,
      })),
      ...found.orders.map((o) => ({
        key: `order:${o.id}`,
        group: t("groupOrders"),
        label: o.customer ?? t("noName"),
        hint: o.items,
        href: "/app/orders",
        Icon: ShoppingBag,
      })),
      ...found.agents.map((a) => ({
        key: `agent:${a.id}`,
        group: t("groupAgents"),
        label: a.name,
        href: `/app/agents/${a.id}/edit`,
        Icon: Bot,
      })),
      ...found.knowledge.map((k) => ({
        key: `kb:${k.id}`,
        group: t("groupKnowledge"),
        label: k.name,
        href: "/app/knowledge",
        Icon: BookOpen,
      })),
      ...pages,
    ]
  }, [found, query, t, ts])

  // Список сменился — выбор возвращается на первый пункт.
  // biome-ignore lint/correctness/useExhaustiveDependencies: сбрасываем по смене списка
  useEffect(() => {
    setActive(0)
  }, [items.length, query])

  function go(item: Item | undefined) {
    if (!item) return
    setOpen(false)
    router.push(item.href)
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault()
      const next = moveIndex(active, items.length, e.key === "ArrowDown" ? 1 : -1)
      setActive(next)
      listRef.current
        ?.querySelector<HTMLElement>(`[data-index="${next}"]`)
        ?.scrollIntoView({ block: "nearest" })
    } else if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      e.preventDefault()
      go(items[active])
    }
  }

  const searched = query.trim().length >= SEARCH_MIN

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t("open")}
        title={t("open")}
        className="flex h-11 shrink-0 items-center gap-2 rounded-full border border-border bg-card px-3.5 text-sm text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <Search className="size-[18px]" aria-hidden />
        <span className="hidden lg:inline">{t("button")}</span>
        <kbd className="hidden rounded-md border px-1.5 py-0.5 font-mono text-[11px] leading-none lg:inline">
          {t("kbd")}
        </kbd>
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          showCloseButton={false}
          className="top-[12%] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-xl"
        >
          <DialogHeader className="sr-only">
            <DialogTitle>{t("open")}</DialogTitle>
            <DialogDescription>{t("placeholder")}</DialogDescription>
          </DialogHeader>
          <div className="flex items-center gap-3 border-b px-4">
            {loading ? (
              <Loader2
                className="size-[18px] shrink-0 animate-spin text-muted-foreground"
                aria-hidden
              />
            ) : (
              <Search className="size-[18px] shrink-0 text-muted-foreground" aria-hidden />
            )}
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder={t("placeholder")}
              aria-label={t("placeholder")}
              role="combobox"
              aria-expanded
              aria-controls="command-palette-list"
              aria-activedescendant={items[active] ? `command-palette-${active}` : undefined}
              autoComplete="off"
              spellCheck={false}
              maxLength={80}
              className="h-14 min-w-0 flex-1 bg-transparent text-[16px] text-foreground outline-none placeholder:text-muted-foreground"
            />
          </div>

          <div
            ref={listRef}
            id="command-palette-list"
            // biome-ignore lint/a11y/useSemanticElements: список вариантов поля combobox, не <select>
            role="listbox"
            // Фокус остаётся в поле ввода; список управляется стрелками оттуда.
            tabIndex={-1}
            aria-label={t("open")}
            className="max-h-[min(24rem,55dvh)] overflow-y-auto p-2"
          >
            {items.length === 0 && (
              <p className="px-3 py-6 text-center text-[15px] text-muted-foreground">
                {searched && loading ? t("loading") : t("empty")}
              </p>
            )}
            {items.map((item, i) => (
              <div key={item.key}>
                {(i === 0 || items[i - 1]?.group !== item.group) && (
                  <p className="px-3 pt-2.5 pb-1 text-xs font-bold tracking-[0.08em] text-muted-foreground uppercase">
                    {item.group}
                  </p>
                )}
                <button
                  type="button"
                  id={`command-palette-${i}`}
                  // biome-ignore lint/a11y/useSemanticElements: пункт списка вариантов поля combobox
                  role="option"
                  aria-selected={i === active}
                  data-index={i}
                  tabIndex={-1}
                  onMouseMove={() => setActive(i)}
                  onClick={() => go(item)}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors",
                    i === active ? "bg-foreground/[0.07]" : "hover:bg-foreground/[0.04]",
                  )}
                >
                  <item.Icon className="size-[18px] shrink-0 text-muted-foreground" aria-hidden />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-[15px] font-semibold text-foreground">
                      {item.label}
                    </span>
                    {item.hint && (
                      <span className="truncate text-[13px] text-muted-foreground">
                        {item.hint}
                      </span>
                    )}
                  </span>
                  {i === active && (
                    <CornerDownLeft className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  )}
                </button>
              </div>
            ))}
          </div>
          <p className="hidden border-t px-4 py-2.5 text-xs text-muted-foreground sm:block">
            {t("hint")}
          </p>
        </DialogContent>
      </Dialog>
    </>
  )
}
