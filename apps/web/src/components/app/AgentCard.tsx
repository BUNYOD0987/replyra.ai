"use client"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { useRouter } from "@/i18n/routing"
import { Link } from "@/i18n/routing"
import { api } from "@/lib/api"
import { cn } from "@/lib/utils"
import type { Agent } from "@replyra/db/schema"
import { Bot, Globe, MessageSquare, Pause, Pencil, Play, Trash2 } from "lucide-react"
import { useTranslations } from "next-intl"
import { useState } from "react"

export default function AgentCard({ agent }: { agent: Agent }) {
  const t = useTranslations("agents")
  const tc = useTranslations("common")
  // Кнопка карточки и заголовок страницы, куда она ведёт, должны называться
  // одинаково: раньше здесь было зашитое «Playground», а страница звалась
  // «Prompt Studio» — два имени одного экрана, оба мимо словаря локалей.
  const tp = useTranslations("promptStudio")
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [deleteFailed, setDeleteFailed] = useState(false)
  // Сколько каналов отвалится вместе с агентом. API отвечает 409, пока
  // владелец не подтвердил: раньше удаление молча ломало бота, а в кабинете
  // тот оставался «active».
  const [channelWarn, setChannelWarn] = useState(0)

  async function toggleStatus() {
    setBusy(true)
    try {
      const next = agent.status === "active" ? "paused" : "active"
      await api.agents({ id: agent.id }).status.patch({ status: next })
      router.refresh()
    } finally {
      setBusy(false)
    }
  }

  async function onDelete(force = false) {
    setBusy(true)
    setDeleteFailed(false)
    try {
      // Eden кладёт HTTP-ошибку в {error}, не бросает — проверяем явно, иначе
      // упавшее удаление молча «успевало» (диалог закрывался, агент оставался).
      const { error } = await api
        .agents({ id: agent.id })
        .delete(undefined, force ? { query: { force: "true" } } : undefined)
      if (error) {
        const payload = error.value as { error?: string; channels?: number } | undefined
        if (payload?.error === "agent_has_channels") {
          setChannelWarn(payload.channels ?? 1)
          return
        }
        setDeleteFailed(true)
        return
      }
      setConfirmOpen(false)
      router.refresh()
    } catch {
      setDeleteFailed(true)
    } finally {
      setBusy(false)
    }
  }

  const isActive = agent.status === "active"

  return (
    <div className="rounded-2xl border bg-card shadow-xs p-6">
      <div className="flex items-start justify-between mb-4">
        <div className="h-11 w-11 rounded-xl bg-primary/15 grid place-items-center">
          <Bot className="h-5 w-5 text-primary" />
        </div>
        <Badge variant={isActive ? "success" : "secondary"}>{t(`status.${agent.status}`)}</Badge>
      </div>

      <h3 className="text-lg font-semibold text-foreground">{agent.name}</h3>
      <div className="mt-2 space-y-1 text-sm text-muted-foreground">
        <div className="flex items-center gap-2">
          <Globe className="h-3.5 w-3.5" /> {agent.language} ·{" "}
          {t(`fields.tone${agent.tone.charAt(0).toUpperCase()}${agent.tone.slice(1)}` as never)}
        </div>
      </div>

      {/* Actions */}
      <div className="mt-5 flex items-center gap-2">
        <Link
          href={`/app/agents/${agent.id}/playground`}
          className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-accent/50 border border-border px-3 py-2 text-xs text-foreground transition-all duration-300 hover:bg-accent hover:border-primary/20"
        >
          <MessageSquare className="h-3.5 w-3.5" />
          {tp("title")}
        </Link>
        <Link
          href={`/app/agents/${agent.id}/edit`}
          className="inline-flex items-center justify-center rounded-lg border border-border px-2.5 py-2 text-muted-foreground transition-all duration-300 hover:text-foreground hover:border-primary/20"
          title={tc("edit")}
        >
          <Pencil className="h-3.5 w-3.5" />
        </Link>
        <button
          type="button"
          onClick={toggleStatus}
          disabled={busy}
          title={isActive ? t("pause") : t("activate")}
          className="inline-flex items-center justify-center rounded-lg border border-border px-2.5 py-2 text-muted-foreground transition-all duration-300 hover:text-primary hover:border-primary/20 disabled:opacity-50"
        >
          {isActive ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
        </button>
        <button
          type="button"
          onClick={() => setConfirmOpen(true)}
          disabled={busy}
          title={t("delete")}
          className="inline-flex items-center justify-center rounded-lg border border-border px-2.5 py-2 text-muted-foreground transition-all duration-300 hover:text-destructive hover:border-destructive/20 disabled:opacity-50"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent className="max-w-sm" closeLabel={tc("close")}>
          <DialogHeader>
            <DialogTitle>{t("confirmDelete")}</DialogTitle>
            <DialogDescription>{t("confirmDeleteDesc", { name: agent.name })}</DialogDescription>
          </DialogHeader>
          {channelWarn > 0 && (
            <p role="alert" className="text-sm text-destructive">
              {t("deleteChannelsWarn", { n: channelWarn })}
            </p>
          )}
          {deleteFailed && (
            <p role="alert" className="text-sm text-destructive">
              {tc("loadError")}
            </p>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)} disabled={busy}>
              {tc("cancel")}
            </Button>
            <Button variant="destructive" onClick={() => onDelete(channelWarn > 0)} disabled={busy}>
              {channelWarn > 0 ? t("deleteAnyway") : t("delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
