"use client"

import { api } from "@/lib/api"
import { AlertTriangle, Loader2 } from "lucide-react"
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
        setError(t("failed"))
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
    <section className="rounded-2xl border border-destructive/30 bg-card shadow-xs p-6">
      <div className="flex items-start gap-3">
        <AlertTriangle className="h-5 w-5 shrink-0 text-destructive mt-0.5" strokeWidth={1.5} />
        <div className="flex-1 min-w-0">
          <h3 className="text-base font-semibold text-foreground">{t("title")}</h3>
          <p className="mt-1 text-sm text-muted-foreground">{t("desc")}</p>

          {!open ? (
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="mt-4 rounded-lg border border-destructive/40 px-4 py-2 text-sm font-medium text-destructive transition-colors duration-300 hover:bg-destructive/10"
            >
              {t("start")}
            </button>
          ) : (
            <div className="mt-4 space-y-3">
              <p className="text-sm text-foreground">{t("confirmPrompt", { email })}</p>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  placeholder={email}
                  autoComplete="off"
                  aria-label={t("confirmLabel")}
                  className="flex-1 h-10 rounded-lg bg-accent/50 border border-border px-3 text-sm text-foreground placeholder:text-muted-foreground/50 outline-none transition-all duration-300 focus:border-destructive/50 focus:ring-[3px] focus:ring-destructive/20"
                />
                <button
                  type="button"
                  onClick={remove}
                  disabled={!matches || loading}
                  className="h-10 rounded-lg bg-destructive px-4 text-sm font-medium text-white transition-all duration-300 hover:bg-destructive/90 disabled:opacity-40 flex items-center justify-center gap-2"
                >
                  {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                  {t("confirmButton")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false)
                    setConfirm("")
                    setError("")
                  }}
                  className="h-10 rounded-lg px-3 text-sm text-muted-foreground transition-colors duration-300 hover:text-foreground"
                >
                  {t("cancel")}
                </button>
              </div>
              {error && <p className="text-xs text-destructive">{error}</p>}
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
