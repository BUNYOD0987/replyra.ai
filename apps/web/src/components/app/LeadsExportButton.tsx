"use client"

import { api } from "@/lib/api"
import { Download, Loader2 } from "lucide-react"
import { useLocale, useTranslations } from "next-intl"
import { useState } from "react"

/**
 * «Забрать лиды файлом»: CSV собирается из НАШИХ диалогов, а не из внешней
 * CRM — поэтому кнопка работает и у тех, кто CRM не подключал вовсе (малый
 * бизнес, живущий в Excel/Google-таблицах). Файл: UTF-8 c BOM и точкой с
 * запятой — иначе русский Excel показывает кракозябры и слепляет колонки.
 */

/** Экранирование по RFC 4180: кавычки удваиваются, поле в кавычках. */
function csvField(v: string): string {
  return `"${v.replace(/"/g, '""')}"`
}

export default function LeadsExportButton() {
  const t = useTranslations("crmB.export")
  const td = useTranslations("dashboard")
  const locale = useLocale()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(false)

  async function download() {
    setError(false)
    setLoading(true)
    try {
      const { data, error: reqError } = await api.conversations.get({
        query: { limit: "200" },
      })
      if (reqError || !data) {
        setError(true)
        return
      }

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
        className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-4 py-2 text-sm font-medium text-foreground transition-all duration-300 hover:border-primary/30 hover:bg-accent disabled:opacity-50"
      >
        {loading ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Download className="h-4 w-4" strokeWidth={1.5} />
        )}
        {t("button")}
      </button>
      {error && <p className="text-[11px] text-destructive">{t("error")}</p>}
    </div>
  )
}
