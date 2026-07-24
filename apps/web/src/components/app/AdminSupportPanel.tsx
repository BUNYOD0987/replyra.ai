"use client"

import { useTranslations } from "next-intl"
import { useEffect, useState } from "react"
import SupportTab from "./admin/SupportTab"
import WorkspacesTab from "./admin/WorkspacesTab"
import type { SupportMsg, Workspace } from "./admin/admin-types"

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3002"

async function getJSON<T>(path: string): Promise<T> {
  const res = await fetch(`${API}${path}`, { credentials: "include" })
  if (!res.ok) throw new Error(String(res.status))
  return res.json()
}

/**
 * Консоль поддержки (support-admin). Урезанная версия developer-панели: только
 * обращения пользователей и список рабочих пространств (тарифы только для
 * чтения). Никаких денег/аудита/CRM/ошибок/очередей и без правки тарифов.
 */
export default function AdminSupportPanel() {
  const t = useTranslations("adminB")
  const [rows, setRows] = useState<Workspace[]>([])
  const [support, setSupport] = useState<SupportMsg[]>([])
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({})
  const [replyOpenId, setReplyOpenId] = useState<string | null>(null)
  const [replyingId, setReplyingId] = useState<string | null>(null)
  const [loadError, setLoadError] = useState(false)

  useEffect(() => {
    Promise.all([
      getJSON<SupportMsg[]>("/admin/support"),
      getJSON<Workspace[]>("/admin/workspaces"),
    ])
      .then(([s, w]) => {
        setSupport(s)
        setRows(w)
      })
      .catch(() => setLoadError(true))
  }, [])

  async function markRead(id: string) {
    setSupport((s) => s.map((m) => (m.id === id ? { ...m, status: "read" } : m)))
    await fetch(`${API}/admin/support/${id}/read`, {
      method: "POST",
      credentials: "include",
    }).catch(() => {})
  }

  async function sendReply(id: string) {
    const text = (replyDrafts[id] ?? "").trim()
    if (!text) return
    setReplyingId(id)
    try {
      const res = await fetch(`${API}/admin/support/${id}/reply`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      })
      if (!res.ok) throw new Error(String(res.status))
      setSupport((s) => s.map((m) => (m.id === id ? { ...m, reply: text, status: "replied" } : m)))
      setReplyDrafts((d) => ({ ...d, [id]: "" }))
      setReplyOpenId(null)
    } catch {
      // черновик остаётся в поле — можно повторить отправку
    } finally {
      setReplyingId(null)
    }
  }

  if (loadError) {
    return <p className="text-sm text-muted-foreground">{t("noAccess")}</p>
  }

  return (
    <div className="space-y-6">
      <SupportTab
        items={support}
        replyDrafts={replyDrafts}
        setReplyDrafts={setReplyDrafts}
        replyOpenId={replyOpenId}
        setReplyOpenId={setReplyOpenId}
        replyingId={replyingId}
        onMarkRead={markRead}
        onReply={sendReply}
      />
      <WorkspacesTab rows={rows} canEditPlan={false} />
    </div>
  )
}
