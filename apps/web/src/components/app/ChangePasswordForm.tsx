"use client"

import FormField from "@/components/app/FormField"
import { authClient } from "@/lib/auth-client"
import { Check, Loader2 } from "lucide-react"
import { useTranslations } from "next-intl"
import { useState } from "react"

/** Те же границы, что у сервера (apps/api/src/lib/auth.ts → emailAndPassword). */
const MIN_PASSWORD = 8
const MAX_PASSWORD = 100

/**
 * Смена пароля. Сервер умел это всегда (better-auth /change-password), а в
 * кабинете формы не было: «Забыли пароль?» ведёт в поддержку, и владелец,
 * заподозривший, что пароль утёк, не мог сменить его сам.
 *
 * «Выйти на других устройствах» включено по умолчанию: пароль меняют чаще
 * всего именно потому, что его мог узнать кто-то ещё, — тогда и его вход
 * должен закончиться. Текущая вкладка остаётся в аккаунте: сервер выдаёт ей
 * новую сессию.
 */
export default function ChangePasswordForm({ email }: { email: string }) {
  const t = useTranslations("settingsB.password")
  const ts = useTranslations("settingsB")
  const ta = useTranslations("auth")
  const [current, setCurrent] = useState("")
  const [next, setNext] = useState("")
  const [revokeOthers, setRevokeOthers] = useState(true)
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle")
  const [error, setError] = useState<{ field: "current" | "next" | "form"; text: string } | null>(
    null,
  )

  function reset() {
    setState("idle")
    setError(null)
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (state === "saving") return
    if (!current) {
      setError({ field: "current", text: ta("fieldErrors.passwordEmpty") })
      return
    }
    if (next.length < MIN_PASSWORD) {
      setError({
        field: "next",
        text: ta("fieldErrors.passwordShort", { count: MIN_PASSWORD - next.length }),
      })
      return
    }
    if (next === current) {
      setError({ field: "next", text: t("errSame") })
      return
    }
    setError(null)
    setState("saving")
    const { error: reqError } = await authClient.changePassword({
      currentPassword: current,
      newPassword: next,
      revokeOtherSessions: revokeOthers,
    })
    if (reqError) {
      setState("idle")
      if (reqError.code === "INVALID_PASSWORD") {
        setError({ field: "current", text: t("errWrong") })
      } else if (reqError.status === 429) {
        setError({ field: "form", text: t("errRateLimit") })
      } else {
        setError({ field: "form", text: ts("saveError") })
      }
      return
    }
    setCurrent("")
    setNext("")
    setState("saved")
  }

  return (
    <section className="rounded-[20px] border bg-card p-5 sm:p-6">
      <h3 className="mb-5 text-lg font-extrabold tracking-[-0.02em] text-foreground">
        {t("title")}
      </h3>
      <form onSubmit={submit} noValidate>
        {/* Логин для менеджера паролей: без него он не знает, к какому
            аккаунту сохранить новый пароль. */}
        <input type="email" name="username" autoComplete="username" value={email} readOnly hidden />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField
            id="current-password"
            name="current-password"
            type="password"
            autoComplete="current-password"
            label={t("current")}
            value={current}
            maxLength={MAX_PASSWORD}
            onChange={(e) => {
              setCurrent(e.target.value)
              reset()
            }}
            error={error?.field === "current" ? error.text : undefined}
          />
          <div className="flex flex-col gap-1.5">
            <FormField
              id="new-password"
              name="new-password"
              type="password"
              autoComplete="new-password"
              label={t("new")}
              value={next}
              maxLength={MAX_PASSWORD}
              onChange={(e) => {
                setNext(e.target.value)
                reset()
              }}
              aria-describedby="new-password-hint"
              error={error?.field === "next" ? error.text : undefined}
            />
            <p id="new-password-hint" className="text-xs text-muted-foreground">
              {ta("passwordHint")}
            </p>
          </div>
        </div>
        <label className="mt-4 flex min-h-11 cursor-pointer items-center gap-2.5 text-[15px] text-foreground">
          <input
            type="checkbox"
            checked={revokeOthers}
            onChange={(e) => setRevokeOthers(e.target.checked)}
            className="size-[18px] cursor-pointer accent-primary"
          />
          {t("revokeOthers")}
        </label>
        <div className="mt-3 flex flex-row-reverse flex-wrap items-center justify-end gap-3">
          {state === "saved" && (
            <output className="flex items-center gap-1.5 text-xs text-success">
              <Check className="h-3.5 w-3.5" aria-hidden /> {t("done")}
            </output>
          )}
          {error?.field === "form" && (
            <span role="alert" className="text-xs text-destructive">
              {error.text}
            </span>
          )}
          <button
            type="submit"
            disabled={state === "saving" || !current || !next}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-primary px-5 text-[15px] font-bold text-primary-foreground transition-colors hover:bg-primary/85 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50"
          >
            {state === "saving" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {t("submit")}
          </button>
        </div>
      </form>
    </section>
  )
}
