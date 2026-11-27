"use client"

import { useCallback, useEffect, useRef, useState } from "react"

/** Адрес API: тот же источник, что у eden-клиента (lib/api). */
const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3002"

type Order = {
  id: string
  items: string
  customerName: string | null
  phone: string | null
  address: string | null
  comment: string | null
  status: string
  createdAt: string
}

type ConvListItem = {
  id: string
  contact: string
  channel: string
  closed: boolean
  messages: number
  lastMessage: string
  lastMessageAt: string
}

type ConvDetail = {
  id: string
  contact: string | null
  channel: string
  closed: boolean
  messages: Array<{ role: string; operator?: boolean; text: string; at: string }>
}

const STATUS_RU: Record<string, string> = {
  new: "Новый",
  confirmed: "Подтверждён",
  shipped: "Отправлен",
  done: "Готов",
  cancelled: "Отменён",
}

const STATUS_FLOW = ["new", "confirmed", "shipped", "done", "cancelled"] as const

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleString("ru-RU", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  })
}

/**
 * Telegram Mini App: кабинет владельца внутри бота его магазина.
 *
 * Telegram подписывает initData — API проверяет HMAC по токену бота
 * (modules/miniapp), поэтому пароля нет: открыл из бота — уже вошёл.
 * Скрипт telegram-web-app.js грузим динамически: CSP со strict-dynamic
 * не пускает статические внешние скрипты, а инжект из trusted-скрипта —
 * пускает.
 */
export default function MiniAppBoard({ botId }: { botId: string }) {
  const [initData, setInitData] = useState<string | null>(null)
  const [sdkError, setSdkError] = useState(false)
  const [tab, setTab] = useState<"orders" | "chats">("orders")
  const [orders, setOrders] = useState<Order[] | null>(null)
  const [convs, setConvs] = useState<ConvListItem[] | null>(null)
  const [openConv, setOpenConv] = useState<ConvDetail | null>(null)
  const [reply, setReply] = useState("")
  const [sending, setSending] = useState(false)
  const [error, setError] = useState("")
  const inited = useRef(false)

  // Ждём Telegram SDK и берём initData.
  useEffect(() => {
    // Dev-only: подсовуть подписанный initData урлом — e2e-тесты миниаппа без
    // настоящего Telegram-вью. В prod-сборке ветка мёртвая.
    if (process.env.NODE_ENV !== "production") {
      const dev = new URLSearchParams(window.location.search).get("tdev")
      if (dev) {
        setInitData(dev)
        return
      }
    }
    let cancelled = false
    const tg = (window as unknown as { Telegram?: { WebApp?: { initData?: string } } }).Telegram
    if (tg?.WebApp?.initData) {
      setInitData(tg.WebApp.initData)
      return
    }
    const s = document.createElement("script")
    s.src = "https://telegram.org/js/telegram-web-app.js"
    s.async = true
    s.onload = () => {
      if (cancelled) return
      const t2 = (window as unknown as { Telegram?: { WebApp?: { initData?: string } } }).Telegram
      t2?.WebApp?.initData ? setInitData(t2.WebApp.initData) : setSdkError(true)
    }
    s.onerror = () => !cancelled && setSdkError(true)
    document.head.appendChild(s)
    return () => {
      cancelled = true
    }
  }, [])

  const api = useCallback(
    async <T,>(path: string, init?: RequestInit): Promise<T> => {
      const sep = path.includes("?") ? "&" : "?"
      const res = await fetch(`${API_BASE}/miniapp${path}${sep}bot=${botId}`, {
        ...init,
        headers: {
          "content-type": "application/json",
          "x-init-data": initData ?? "",
          ...(init?.headers ?? {}),
        },
      })
      const body = (await res.json().catch(() => ({}))) as T & { error?: string }
      if (!res.ok) throw new Error(body?.error ?? `HTTP ${res.status}`)
      return body as T
    },
    [initData, botId],
  )

  const [authed, setAuthed] = useState<boolean | null>(null)
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [signingIn, setSigningIn] = useState(false)
  const locale = window.location.pathname.split("/")[1] || "ru"

  // Уже залогинен в этом вэб-вью? Сессия better-auth живёт неделю —
  // Telegram открывает сайт сразу, без формы.
  useEffect(() => {
    if (!initData || authed !== null) return
    fetch(`${API_BASE}/api/auth/get-session`, { credentials: "include" })
      .then((r) => r.json())
      .then((data) => {
        if (data?.user) {
          setAuthed(true)
          window.location.replace(`/${locale}/app?from=telegram`)
          return
        }
        setAuthed(false)
      })
      .catch(() => setAuthed(false))
  }, [initData, authed, locale])

  async function signIn() {
    if (!email.trim() || !password || signingIn) return
    setSigningIn(true)
    setError("")
    try {
      await api("/login", {
        method: "POST",
        body: JSON.stringify({ email: email.trim(), password }),
      })
      window.location.replace(`/${locale}/app?from=telegram`)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка")
    } finally {
      setSigningIn(false)
    }
  }

  // Загрузка списков, как только есть initData.
  useEffect(() => {
    if (!initData) return
    void api<Order[]>("/orders")
      .then(setOrders)
      .catch((e) => setError(e instanceof Error ? e.message : "Ошибка"))
    void api<ConvListItem[]>("/conversations")
      .then(setConvs)
      .catch((e) => setError(e instanceof Error ? e.message : "Ошибка"))
  }, [initData, api])

  async function sendReply() {
    if (!openConv || !reply.trim()) return
    setSending(true)
    setError("")
    try {
      await api(`/conversations/${openConv.id}/reply`, {
        method: "POST",
        body: JSON.stringify({ text: reply.trim() }),
      })
      const fresh = await api<ConvDetail>(`/conversations/${openConv.id}`)
      setOpenConv(fresh)
      setReply("")
      void api<ConvListItem[]>("/conversations").then(setConvs)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка")
    } finally {
      setSending(false)
    }
  }

  async function resume(convId: string) {
    setError("")
    try {
      await api(`/conversations/${convId}/resume`, { method: "POST", body: JSON.stringify({}) })
      const fresh = await api<ConvDetail>(`/conversations/${convId}`)
      setOpenConv(fresh)
      void api<ConvListItem[]>("/conversations").then(setConvs)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка")
    }
  }

  async function setStatus(orderId: string, status: string) {
    setError("")
    try {
      await api("/orders/status", {
        method: "POST",
        body: JSON.stringify({ id: orderId, status }),
      })
      setOrders((prev) =>
        prev ? prev.map((o) => (o.id === orderId ? { ...o, status } : o)) : prev,
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка")
    }
  }

  async function openConversation(id: string) {
    setError("")
    try {
      const detail = await api<ConvDetail>(`/conversations/${id}`)
      setOpenConv(detail)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка")
    }
  }

  if (sdkError) {
    return (
      <div className="grid min-h-svh place-items-center px-6 text-center">
        <div className="space-y-2">
          <p className="text-[15px] font-bold">Открой из Telegram</p>
          <p className="text-sm text-muted-foreground">
            Кнопка меню бота магазина — кабинет откроется внутри Telegram
          </p>
        </div>
      </div>
    )
  }

  if (!initData) {
    return (
      <div className="grid min-h-svh place-items-center">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
          Загрузка…
        </div>
      </div>
    )
  }

  if (openConv) {
    return (
      <div className="flex min-h-svh flex-col">
        <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-white/10 bg-black/70 px-4 py-3 backdrop-blur">
          <button
            type="button"
            onClick={() => setOpenConv(null)}
            className="rounded-lg px-2 py-1 text-sm text-white/70 hover:text-white"
          >
            ←
          </button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold">{openConv.contact ?? "Клиент"}</p>
            <p className="text-xs text-white/50">{openConv.channel}</p>
          </div>
          {!openConv.closed ? (
            <button
              type="button"
              onClick={() => void resume(openConv.id)}
              className="rounded-lg border border-white/20 px-2.5 py-1.5 text-xs text-white/80 hover:bg-white/10"
            >
              Вернуть агенту
            </button>
          ) : null}
        </header>

        <div className="flex-1 space-y-2.5 px-4 py-4">
          {openConv.messages.map((m) => {
            const mine = m.role === "user"
            return (
              <div key={m.at} className={`flex ${mine ? "justify-start" : "justify-end"}`}>
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-snug ${
                    mine
                      ? "bg-white/10 text-white"
                      : m.operator
                        ? "bg-amber-500/90 text-black"
                        : "bg-emerald-600/90 text-white"
                  }`}
                >
                  {m.operator ? (
                    <span className="mb-0.5 block text-[10px] opacity-70">вы</span>
                  ) : null}
                  {m.text}
                  <span className="mt-1 block text-[10px] opacity-60">{fmtDate(m.at)}</span>
                </div>
              </div>
            )
          })}
          {openConv.messages.length === 0 ? (
            <p className="pt-8 text-center text-sm text-white/40">Пока нет сообщений</p>
          ) : null}
        </div>

        <div className="sticky bottom-0 border-t border-white/10 bg-black/70 px-3 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur">
          <div className="flex gap-2">
            <input
              value={reply}
              onChange={(e) => setReply(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void sendReply()}
              placeholder="Ответить клиенту…"
              className="min-w-0 flex-1 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-sm text-white outline-none placeholder:text-white/40 focus:border-white/40"
              maxLength={4000}
            />
            <button
              type="button"
              onClick={() => void sendReply()}
              disabled={sending || !reply.trim()}
              className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-40"
            >
              {sending ? "…" : "→"}
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-svh pb-8">
      {/* Вкладки */}
      <div className="sticky top-0 z-10 flex gap-1.5 border-b border-white/10 bg-black/70 p-3 backdrop-blur">
        {(
          [
            ["orders", "Заказы"],
            ["chats", "Диалоги"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`flex-1 rounded-xl px-3 py-2.5 text-sm font-bold transition-colors ${
              tab === id ? "bg-white/15 text-white" : "text-white/50 hover:text-white"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {error ? (
        <p className="mx-3 mt-3 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-400">
          {error}
        </p>
      ) : null}

      {/* Вход: тот же аккаунт, что и на сайте. Залогинился раз — дальше
          Telegram открывает кабинет сразу. Пока не вошёл — упрощённая доска. */}
      {authed === false ? (
        <div className="mx-3 mt-3 rounded-2xl border border-white/10 bg-white/[0.04] p-4">
          <p className="text-sm font-bold">Войти в кабинет</p>
          <p className="mt-1 text-[13px] leading-snug text-white/60">
            Тот же email и пароль, что и на сайте. Залогинишься один раз — кабинет открывается
            сразу.
          </p>
          <div className="mt-3 flex flex-col gap-2">
            <input
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              type="email"
              placeholder="Email"
              autoComplete="username"
              className="w-full rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-sm text-white outline-none placeholder:text-white/40 focus:border-white/40"
            />
            <input
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              type="password"
              placeholder="Пароль"
              autoComplete="current-password"
              onKeyDown={(e) => e.key === "Enter" && void signIn()}
              className="w-full rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-sm text-white outline-none placeholder:text-white/40 focus:border-white/40"
            />
            <button
              type="button"
              onClick={() => void signIn()}
              disabled={signingIn || !email.trim() || !password}
              className="w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-bold text-white disabled:opacity-40"
            >
              {signingIn ? "Входим…" : "Войти"}
            </button>
          </div>
        </div>
      ) : null}

      {tab === "orders" ? (
        <div className="space-y-2.5 p-3">
          {orders === null ? (
            <p className="pt-8 text-center text-sm text-white/40">Загрузка…</p>
          ) : orders.length === 0 ? (
            <p className="pt-8 text-center text-sm text-white/40">
              Заказов пока нет — агент соберёт их из диалогов
            </p>
          ) : (
            orders.map((o) => (
              <div key={o.id} className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-sm font-semibold leading-snug">{o.items}</p>
                  <span
                    className={`flex-none rounded-full px-2.5 py-1 text-[11px] font-bold ${
                      o.status === "done"
                        ? "bg-emerald-500/20 text-emerald-400"
                        : o.status === "cancelled"
                          ? "bg-red-500/20 text-red-400"
                          : "bg-amber-500/20 text-amber-400"
                    }`}
                  >
                    {STATUS_RU[o.status] ?? o.status}
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-white/50">
                  {o.customerName ?? "—"}
                  {o.phone ? ` · ${o.phone}` : ""} · {fmtDate(o.createdAt)}
                </p>
                {o.address ? <p className="mt-0.5 text-xs text-white/50">{o.address}</p> : null}
                {/* Кнопки смены статуса: только следующий логичный шаг */}
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {STATUS_FLOW.filter(
                    (s) => s !== o.status && !(o.status === "cancelled" || o.status === "done"),
                  ).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => void setStatus(o.id, s)}
                      className="rounded-lg border border-white/15 px-2.5 py-1.5 text-xs text-white/75 transition-colors hover:bg-white/10"
                    >
                      {s === "cancelled" ? "Отменить" : `→ ${STATUS_RU[s]}`}
                    </button>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="space-y-2.5 p-3">
          {convs === null ? (
            <p className="pt-8 text-center text-sm text-white/40">Загрузка…</p>
          ) : convs.length === 0 ? (
            <p className="pt-8 text-center text-sm text-white/40">Диалогов пока нет</p>
          ) : (
            convs.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => void openConversation(c.id)}
                className="w-full rounded-2xl border border-white/10 bg-white/[0.04] p-4 text-left transition-colors hover:bg-white/[0.08]"
              >
                <div className="flex items-center justify-between gap-3">
                  <p className="truncate text-sm font-bold">{c.contact}</p>
                  <span className="flex-none text-[11px] text-white/40">{c.channel}</span>
                </div>
                <p className="mt-1 line-clamp-2 text-[13px] leading-snug text-white/60">
                  {c.lastMessage || "—"}
                </p>
                <p className="mt-1 text-[11px] text-white/40">
                  {fmtDate(c.lastMessageAt)} · {c.messages} сообщ.
                  {c.closed ? " · решён" : ""}
                </p>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  )
}
