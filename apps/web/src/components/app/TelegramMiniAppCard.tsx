"use client"

import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { Loader2 } from "lucide-react"
import { useTranslations } from "next-intl"
import { useState } from "react"

/**
 * Привязка Telegram к полному кабинету: владелец получает одноразовый код
 * и вводит его в мини-аппе бота (Кнопка меню → «Кабинет»). После ввода
 * /miniapp/session выпекает сессию better-auth, и в Telegram работает весь
 * сайт целиком.
 */
export default function TelegramMiniAppCard() {
  const t = useTranslations("settingsB.telegram")
  const [code, setCode] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [copied, setCopied] = useState(false)

  async function generate() {
    setBusy(true)
    setError("")
    try {
      const { data, error: apiError } = await api.miniapp["link-code"].post()
      if (apiError) throw new Error(String(apiError.value ?? "Ошибка"))
      if (!data || !("code" in data)) throw new Error("Ошибка")
      setCode(data.code)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка")
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="rounded-[20px] border bg-card p-5 sm:p-6">
      <h3 className="text-lg font-extrabold tracking-[-0.02em] text-foreground">{t("title")}</h3>
      <p className="mt-2 text-[15px] leading-normal text-foreground/75">{t("hint")}</p>
      <ol className="mt-3 flex flex-col gap-1.5 text-[13px] text-foreground/80">
        <li>1. {t("step1")}</li>
        <li>2. {t("step2")}</li>
      </ol>
      <div className="mt-4 flex flex-wrap items-center gap-2.5">
        <Button type="button" onClick={() => void generate()} disabled={busy}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : null}
          {code ? t("regenerate") : t("generate")}
        </Button>
        {code ? (
          <>
            <code className="rounded-xl bg-secondary px-4 py-2.5 font-mono text-lg font-bold tracking-[0.3em]">
              {code}
            </code>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                void navigator.clipboard.writeText(code)
                setCopied(true)
                setTimeout(() => setCopied(false), 1500)
              }}
            >
              {copied ? t("copied") : t("copy")}
            </Button>
          </>
        ) : null}
      </div>
      {error ? <p className="mt-3 text-sm text-destructive">{error}</p> : null}
    </section>
  )
}
