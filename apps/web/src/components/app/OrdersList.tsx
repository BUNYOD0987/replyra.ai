"use client"

import { Link } from "@/i18n/routing"
import { api } from "@/lib/api"
import { Loader2, MessageSquareText, ShoppingBag } from "lucide-react"
import { useLocale, useTranslations } from "next-intl"
import { useCallback, useEffect, useState } from "react"

type Status = "new" | "confirmed" | "done" | "cancelled"
type Order = {
  id: string
  conversationId: string | null
  channel: string | null
  customerName: string | null
  phone: string | null
  items: string
  address: string | null
  comment: string | null
  status: string
  createdAt: string | Date
}

const STATUSES: Status[] = ["new", "confirmed", "done", "cancelled"]

/** Цвет статуса: новый заказ должен бросаться в глаза, закрытые — уходить в фон. */
const STATUS_TONE: Record<string, string> = {
  new: "border-warning/40 text-warning",
  confirmed: "border-primary/40 text-foreground",
  done: "border-success/40 text-success",
  cancelled: "border-border text-muted-foreground",
}

/**
 * Заказы, которые агент собрал в чатах.
 *
 * Создаёт их не владелец, а агент: клиент пишет «хочу два платья», агент
 * уточняет телефон и адрес и сохраняет заказ. Здесь владелец видит, кому
 * перезвонить, и отмечает, что с заказом стало.
 */
export default function OrdersList() {
  const t = useTranslations("orders")
  const locale = useLocale()
  const [orders, setOrders] = useState<Order[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [error, setError] = useState("")

  const load = useCallback(async () => {
    const { data, error: reqError } = await api.orders.get()
    if (reqError || !data) {
      setFailed(true)
      return
    }
    setFailed(false)
    setOrders(data as Order[])
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  // Статус меняется сразу, а при сбое возвращается: иначе владелец видел бы
  // «выполнен» у заказа, который на сервере так и остался новым.
  async function setStatus(id: string, status: Status) {
    const before = orders
    setError("")
    setOrders((list) => list?.map((o) => (o.id === id ? { ...o, status } : o)) ?? list)
    const { error: reqError } = await api.orders({ id }).patch({ status })
    if (reqError) {
      setOrders(before)
      setError(t("errStatus"))
    }
  }

  if (failed) {
    return <p className="text-sm text-destructive">{t("errLoad")}</p>
  }
  if (orders === null) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" aria-hidden />
        {t("loading")}
      </p>
    )
  }
  if (orders.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-2xl border bg-card px-6 py-14 text-center">
        <ShoppingBag className="size-8 text-muted-foreground" aria-hidden />
        <p className="text-[15px] font-bold text-foreground">{t("emptyTitle")}</p>
        <p className="max-w-md text-sm text-muted-foreground">{t("emptyHint")}</p>
      </div>
    )
  }

  const when = (at: string | Date) =>
    new Date(at).toLocaleString(locale, {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    })

  return (
    <div className="space-y-3">
      {error && <p className="text-sm text-destructive">{error}</p>}
      <ul className="space-y-3">
        {orders.map((o) => (
          <li key={o.id} className="rounded-2xl border bg-card p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <p className="text-[15px] font-bold text-foreground">
                  {o.customerName || t("noName")}
                  {o.phone && (
                    <>
                      {" · "}
                      <a
                        href={`tel:${o.phone.replace(/[^\d+]/g, "")}`}
                        className="font-semibold underline-offset-4 hover:underline"
                      >
                        {o.phone}
                      </a>
                    </>
                  )}
                </p>
                <p className="text-xs text-muted-foreground">
                  {when(o.createdAt)}
                  {o.channel
                    ? ` · ${t.has(`channel.${o.channel}`) ? t(`channel.${o.channel}`) : o.channel}`
                    : ""}
                </p>
              </div>
              <select
                aria-label={t("statusLabel")}
                value={STATUSES.includes(o.status as Status) ? o.status : "new"}
                onChange={(e) => void setStatus(o.id, e.target.value as Status)}
                className={`h-10 rounded-[12px] border bg-card px-3 text-sm font-semibold ${STATUS_TONE[o.status] ?? ""}`}
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {t(`status.${s}`)}
                  </option>
                ))}
              </select>
            </div>

            <p className="mt-3 whitespace-pre-line text-[15px] leading-relaxed text-foreground">
              {o.items}
            </p>
            {o.address && (
              <p className="mt-2 text-sm text-foreground/80">
                <span className="text-muted-foreground">{t("address")}: </span>
                {o.address}
              </p>
            )}
            {o.comment && (
              <p className="mt-1 text-sm text-foreground/80">
                <span className="text-muted-foreground">{t("comment")}: </span>
                {o.comment}
              </p>
            )}
            {o.conversationId && (
              <Link
                href={`/app/conversations?open=${o.conversationId}`}
                className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-foreground/80 underline-offset-4 hover:underline"
              >
                <MessageSquareText className="size-4" aria-hidden />
                {t("openDialog")}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
