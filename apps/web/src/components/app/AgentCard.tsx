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
import type { Agent } from "@replyra/db/schema"
import { Pause, Play } from "lucide-react"
import { useLocale, useTranslations } from "next-intl"
import { useState } from "react"

/**
 * Карточка агента: кто он, в каком состоянии и что с ним можно сделать.
 * «Проверить» открывает тест рядом (onTest) — раньше ради одного вопроса
 * приходилось уходить на отдельную страницу Playground и возвращаться.
 */
export default function AgentCard({
  agent,
  selected = false,
  onTest,
}: {
  agent: Agent
  /** Этот агент сейчас открыт в тесте справа. */
  selected?: boolean
  onTest?: () => void
}) {
  const t = useTranslations("agents")
  const tc = useTranslations("common")
  const router = useRouter()
  const locale = useLocale()
  const [busy, setBusy] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [deleteFailed, setDeleteFailed] = useState(false)
  // Что пропадёт вместе с агентом. API отвечает 409, пока владелец не
  // подтвердил: раньше удаление молча ломало бота (в кабинете тот оставался
  // «active») и так же молча стирало все диалоги агента — подтверждение
  // говорило только о «настройках».
  const [warn, setWarn] = useState<{ channels: number; conversations: number } | null>(null)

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
        const payload = error.value as
          | { error?: string; channels?: number; conversations?: number }
          | undefined
        // agent_has_history — только диалоги, без каналов. API до этой правки
        // знал лишь agent_has_channels и числа диалогов не присылал.
        if (payload?.error === "agent_has_channels" || payload?.error === "agent_has_history") {
          setWarn({
            channels: payload.channels ?? (payload.error === "agent_has_channels" ? 1 : 0),
            conversations: payload.conversations ?? 0,
          })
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
  const toneKey = `fields.tone${agent.tone.charAt(0).toUpperCase()}${agent.tone.slice(1)}`
  const language = ["uz", "ru", "en"].includes(agent.language)
    ? t(`langNames.${agent.language}` as never)
    : agent.language

  return (
    <div
      className={`flex flex-col gap-4 rounded-[20px] border bg-card p-5 transition-colors sm:p-6 ${
        selected ? "border-foreground/35" : ""
      }`}
    >
      <div className="flex items-start gap-3.5">
        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-brand text-base font-extrabold text-brand-foreground">
          {agent.name.charAt(0).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-lg font-extrabold tracking-[-0.01em] text-foreground">
            {agent.name}
          </h3>
          <p className="text-[13px] leading-snug text-muted-foreground">
            {t("toneLine", {
              language,
              tone: t(toneKey as never).toLocaleLowerCase(locale),
            })}
          </p>
        </div>
        <Badge variant={isActive ? "success" : "default"}>
          <span
            className={`size-1.5 rounded-full ${isActive ? "bg-online" : "bg-muted-foreground"}`}
            aria-hidden
          />
          {t(`status.${agent.status}`)}
        </Badge>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button asChild variant="outline" size="sm">
          <Link href={`/app/agents/${agent.id}/edit`}>{t("configure")}</Link>
        </Button>
        {onTest ? (
          <Button variant="ghost" size="sm" onClick={onTest} aria-pressed={selected}>
            {t("test")}
          </Button>
        ) : (
          <Button asChild variant="ghost" size="sm">
            <Link href={`/app/agents/${agent.id}/playground`}>{t("test")}</Link>
          </Button>
        )}
        {/* Пауза — иконкой: с подписью «Приостановить» четыре кнопки не
            помещались в карточку, и «Удалить» уезжала на вторую строку. */}
        <Button
          variant="ghost"
          size="icon"
          onClick={toggleStatus}
          disabled={busy}
          aria-label={isActive ? t("pause") : t("activate")}
          title={isActive ? t("pause") : t("activate")}
        >
          {isActive ? <Pause className="size-4" /> : <Play className="size-4" />}
        </Button>
        <Button
          variant="danger"
          size="sm"
          className="ml-auto"
          onClick={() => setConfirmOpen(true)}
          disabled={busy}
        >
          {t("delete")}
        </Button>
      </div>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent className="max-w-sm" closeLabel={tc("close")}>
          <DialogHeader>
            <DialogTitle>{t("confirmDelete")}</DialogTitle>
            <DialogDescription>{t("confirmDeleteDesc", { name: agent.name })}</DialogDescription>
          </DialogHeader>
          {warn && warn.conversations > 0 && (
            <p role="alert" className="text-sm text-destructive">
              {t("deleteHistoryWarn", { n: warn.conversations })}
            </p>
          )}
          {warn && warn.channels > 0 && (
            <p role="alert" className="text-sm text-destructive">
              {t("deleteChannelsWarn", { n: warn.channels })}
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
            <Button variant="destructive" onClick={() => onDelete(warn !== null)} disabled={busy}>
              {warn ? t("deleteAnyway") : t("delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
