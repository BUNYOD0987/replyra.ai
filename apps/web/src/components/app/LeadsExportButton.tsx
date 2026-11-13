"use client"

import { api } from "@/lib/api"
import { csvField } from "@/lib/csv"
import type { LeadFilters } from "@/lib/leads"
import { Download, Loader2 } from "lucide-react"
import { useLocale, useTranslations } from "next-intl"
import { useState } from "react"

/**
 * «Забрать лиды файлом»: CSV собирается из НАШИХ диалогов, а не из внешней
 * CRM — поэтому кнопка работает и у тех, кто CRM не подключал вовсе (малый
 * бизнес, живущий в Excel/Google-таблицах). Файл: UTF-8 c BOM и точкой с
 * запятой — иначе русский Excel показывает кракозябры и слепляет колонки.
 */

/**
 * Одна страница API — 200 диалогов (жёсткий потолок роута). Файл обязан
 * содержать всё, поэтому страницы листаются до конца; PAGE_CAP — предохранитель
 * от бесконечного цикла, а не тихая обрезка: когда он срабатывает, кнопка
 * говорит владельцу, сколько строк попало в файл.
 */
const PAGE_SIZE = 200
const PAGE_CAP = 25

/** Одна страница инбокса; null — запрос не удался. */
async function fetchPage(offset: number, filters: LeadFilters) {
  // Тот же маршрут и те же фильтры, что у списка лидов на странице: в файл
  // попадает ровно то, что владелец видит на экране, только целиком.
  const { data, error } = await api.conversations.leads.get({
    query: { ...filters, limit: String(PAGE_SIZE), offset: String(offset) },
  })
  if (error || !data || !("items" in data)) return null
  return data.items
}

type Lead = NonNullable<Awaited<ReturnType<typeof fetchPage>>>[number]

export default function LeadsExportButton({ filters = {} }: { filters?: LeadFilters }) {
  const t = useTranslations("crmB.export")
  const td = useTranslations("dashboard")
  const locale = useLocale()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(false)
  const [empty, setEmpty] = useState(false)
  const [capped, setCapped] = useState(0)

  async function download() {
    setError(false)
    setEmpty(false)
    setCapped(0)
    setLoading(true)
    try {
      const data: Lead[] = []
      const seen = new Set<string>()
      let truncated = false
      for (let page = 0; ; page++) {
        if (page === PAGE_CAP) {
          truncated = true
          break
        }
        const chunk = await fetchPage(page * PAGE_SIZE, filters)
        if (chunk === null) {
          setError(true)
          return
        }
        // Отбор по id, а не слепое склеивание страниц. Если API не понимает
        // offset (например, кабинет уже выкачен, а сервер ещё нет), вторая
        // страница вернёт ту же первую — без этой проверки в файл уехали бы
        // тысячи дублей вместо честного «это всё».
        const fresh = chunk.filter((c) => !seen.has(c.id))
        for (const c of fresh) seen.add(c.id)
        // Песочница («web») — проверки самого владельца, а не лиды: в файле
        // она выглядела строкой «Песочница;…» среди клиентов. В «Диалогах» её
        // по-прежнему видно, из выгрузки — нет.
        data.push(...fresh.filter((c) => c.channel !== "web"))
        if (chunk.length < PAGE_SIZE || fresh.length === 0) break
      }

      // Пустой файл с одними заголовками выглядит как поломка: раньше кнопка
      // молча скачивала именно его, когда диалогов ещё не было.
      if (data.length === 0) {
        setEmpty(true)
        return
      }
      if (truncated) setCapped(data.length)

      const channelLabels: Record<string, string> = {
        web: td("channels.web"),
        widget: td("channels.widget"),
        telegram: td("channels.telegram"),
        instagram: td("channels.instagram"),
        whatsapp: td("channels.whatsapp"),
      }
      const statusLabels: Record<string, string> = {
        active: td("recent.statusActive"),
        handoff: td("recent.statusHandoff"),
        closed: td("recent.statusClosed"),
      }
      const fmt = new Intl.DateTimeFormat(locale, {
        timeZone: "Asia/Tashkent",
        dateStyle: "short",
        timeStyle: "short",
      })

      const header = [
        t("colDate"),
        t("colChannel"),
        t("colName"),
        t("colAgent"),
        t("colStatus"),
        t("colMessages"),
        t("colLastMessage"),
      ]
      const rows = data.map((c) => [
        // startedAt появился позже lastMessageAt: пока прод-API не перевыкачен,
        // поля может не быть — дата последнего сообщения лучше «Invalid Date».
        fmt.format(new Date(c.startedAt ?? c.lastMessageAt)),
        channelLabels[c.channel] ?? c.channel,
        c.contactName ?? "",
        c.agentName,
        statusLabels[c.status] ?? c.status,
        String(c.messageCount),
        c.lastMessage.slice(0, 500),
      ])

      const csv = [header, ...rows].map((r) => r.map(csvField).join(";")).join("\r\n")
      // BOM обязателен: без него Excel на Windows открывает UTF-8 как CP1251.
      const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" })
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = `replyra-leads-${new Date().toISOString().slice(0, 10)}.csv`
      a.click()
      URL.revokeObjectURL(url)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={download}
        disabled={loading}
        className="inline-flex h-11 items-center gap-2 rounded-full bg-secondary px-5 text-[15px] font-semibold text-foreground transition-colors hover:bg-foreground/[0.09] disabled:opacity-50"
      >
        {loading ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Download className="h-4 w-4" strokeWidth={1.5} />
        )}
        {t("button")}
      </button>
      {error && <p className="text-xs text-destructive">{t("error")}</p>}
      {empty && <p className="text-xs text-muted-foreground">{t("empty")}</p>}
      {capped > 0 && <p className="text-xs text-muted-foreground">{t("capped", { n: capped })}</p>}
    </div>
  )
}
