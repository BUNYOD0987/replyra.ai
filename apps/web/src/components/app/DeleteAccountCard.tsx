"use client"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { api } from "@/lib/api"
import { Loader2 } from "lucide-react"
import { useLocale, useTranslations } from "next-intl"
import { useState } from "react"

/**
 * Удаление аккаунта. Действие необратимое, поэтому спрятано за раскрытием и
 * требует напечатать свой email: диалог «вы уверены?» проматывают не читая,
 * а набранный вручную адрес — осознанное действие.
 */
export default function DeleteAccountCard({ email }: { email: string }) {
  const t = useTranslations("settingsB.deleteAccount")
  const locale = useLocale()
  const [open, setOpen] = useState(false)
  const [confirm, setConfirm] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")

  const matches = confirm.trim().toLowerCase() === email.toLowerCase()

  async function remove() {
    if (!matches || loading) return
    setError("")
    setLoading(true)
    try {
      const { error: reqError } = await api.account.delete({ confirmEmail: confirm.trim() })
      if (reqError) {
        const code = (reqError as { value?: { error?: string } } | undefined)?.value?.error
        setError(t(code === "protected_user" ? "protected" : "failed"))
        return
      }
      // Полная перезагрузка, а не router.push: сессия указывает на удалённого
      // пользователя, и кэш клиента надо сбросить целиком, иначе кабинет мигнёт
      // пустыми данными и ошибками. Локаль в адресе обязательна — без неё
      // определитель языка уводил русскоязычного владельца на узбекскую версию.
      window.location.href = `/${locale}`
    } finally {
      setLoading(false)
    }
  }

  return (
    <section className="rounded-[20px] border border-destructive/30 bg-card p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 basis-72">
          <h3 className="text-lg font-extrabold tracking-[-0.02em] text-destructive">
            {t("title")}
          </h3>
          <p className="mt-1 text-[15px] leading-normal text-foreground/75">{t("desc")}</p>
        </div>
        {/* Первый шаг — контурная кнопка: удаление подтверждается вводом email,
            и только там кнопка становится красной и залитой. */}
        {!open && (
          <Button variant="danger" onClick={() => setOpen(true)}>
            {t("start")}
          </Button>
        )}
      </div>

      {open && (
        <div className="mt-4 flex flex-col gap-3 border-t pt-4">
          <p className="text-[15px] text-foreground">{t("confirmPrompt", { email })}</p>
          <div className="flex flex-col gap-2.5 sm:flex-row">
            <Input
              id="delete-confirm"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              placeholder={email}
              autoComplete="off"
              aria-label={t("confirmLabel")}
              className="flex-1"
            />
            <Button
              variant="destructive"
              className="h-12"
              onClick={remove}
              disabled={!matches || loading}
            >
              {loading && <Loader2 className="size-4 animate-spin" />}
              {t("confirmButton")}
            </Button>
            <Button
              variant="ghost"
              className="h-12"
              onClick={() => {
                setOpen(false)
                setConfirm("")
                setError("")
              }}
            >
              {t("cancel")}
            </Button>
          </div>
          {error && <p className="text-sm font-medium text-destructive">{error}</p>}
        </div>
      )}
    </section>
  )
}
