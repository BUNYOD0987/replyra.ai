"use client"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Loader2 } from "lucide-react"
import { useTranslations } from "next-intl"
import type { ReactNode } from "react"

/**
 * «Вы уверены?» для денежных и необратимых действий консоли: включить тариф по
 * заявке, сменить тариф select'ом, убрать админа. Раньше все три срабатывали с
 * одного клика — промах мышью по select сбрасывал клиенту оплаченный период.
 *
 * Не новый примитив, а тот же Dialog + две кнопки, что у удаления агента
 * (AgentCard), собранный один раз на три места. Пока действие идёт, диалог не
 * закрывается: иначе ошибка ответа показалась бы уже некому.
 */
export default function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  destructive = false,
  busy = false,
  error,
  children,
  onConfirm,
  onCancel,
}: {
  open: boolean
  title: string
  description: string
  confirmLabel: string
  /** Красная кнопка — для того, что отнимает доступ. */
  destructive?: boolean
  busy?: boolean
  error?: string | null
  /** Дополнительный выбор внутри диалога (например, срок тарифа). */
  children?: ReactNode
  onConfirm: () => void
  onCancel: () => void
}) {
  const tc = useTranslations("common")
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o && !busy) onCancel()
      }}
    >
      <DialogContent className="max-w-sm" closeLabel={tc("close")}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {children}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onCancel} disabled={busy}>
            {tc("cancel")}
          </Button>
          <Button
            variant={destructive ? "destructive" : "default"}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy && <Loader2 className="size-4 animate-spin" />}
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
