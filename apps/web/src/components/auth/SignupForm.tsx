"use client"

import FormField from "@/components/app/FormField"
import { useRouter } from "@/i18n/routing"
import { signUp } from "@/lib/auth-client"
import { ArrowRight, Loader2 } from "lucide-react"
import { useTranslations } from "next-intl"
import { useState } from "react"

export default function SignupForm() {
  const t = useTranslations("auth")
  const router = useRouter()

  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError("")
    setLoading(true)

    try {
      const { error: signUpError } = await signUp.email({ name, email, password })
      if (signUpError) {
        setError(t("errors.email_taken"))
        setLoading(false)
        return
      }
      router.push("/app/dashboard")
      router.refresh()
    } catch {
      setError(t("errors.generic"))
      setLoading(false)
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <FormField
        name="name"
        type="text"
        label={t("name")}
        placeholder={t("namePlaceholder")}
        value={name}
        onChange={(e) => setName(e.target.value)}
        required
        autoComplete="name"
        className="h-auto rounded-[13px] border-[var(--lp-line)] bg-[var(--lp-card)] px-[17px] py-3.5 text-[0.96rem] hover:border-[var(--lp-line)] focus:border-[var(--lp-ink)] focus:ring-[3px] focus:ring-[var(--lp-focus)] focus:bg-[var(--lp-card)]"
      />
      <FormField
        name="email"
        type="email"
        label={t("email")}
        placeholder={t("emailPlaceholder")}
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        required
        autoComplete="email"
        className="h-auto rounded-[13px] border-[var(--lp-line)] bg-[var(--lp-card)] px-[17px] py-3.5 text-[0.96rem] hover:border-[var(--lp-line)] focus:border-[var(--lp-ink)] focus:ring-[3px] focus:ring-[var(--lp-focus)] focus:bg-[var(--lp-card)]"
      />
      <div>
        <FormField
          name="password"
          type="password"
          label={t("password")}
          placeholder={t("passwordPlaceholder")}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          autoComplete="new-password"
          error={password.length > 0 && password.length < 8 ? t("passwordHint") : undefined}
          className="h-auto rounded-[13px] border-[var(--lp-line)] bg-[var(--lp-card)] px-[17px] py-3.5 text-[0.96rem] hover:border-[var(--lp-line)] focus:border-[var(--lp-ink)] focus:ring-[3px] focus:ring-[var(--lp-focus)] focus:bg-[var(--lp-card)]"
        />
      </div>

      {error && (
        <div className="rounded-xl border border-[var(--lp-error-border)] bg-[var(--lp-error-bg)] px-3.5 py-2.5 text-sm font-semibold text-[var(--lp-error)]">
          {error}
        </div>
      )}

      <button
        type="submit"
        disabled={loading || password.length < 8}
        className="group flex w-full items-center justify-between rounded-full bg-[var(--lp-ink)] py-2 pl-6 pr-2 text-[0.96rem] font-bold text-[var(--lp-paper)] transition-shadow duration-500 ease-[var(--lp-ease)] hover:shadow-[0_14px_40px_-10px_rgba(24,21,18,0.55)] active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed"
      >
        {loading ? (
          <>
            {t("signupBtn")}
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/14">
              <Loader2 className="h-4 w-4 animate-spin" />
            </span>
          </>
        ) : (
          <>
            {t("signupBtn")}
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/14 transition-transform duration-500 ease-[var(--lp-ease)] group-hover:-translate-y-px group-hover:translate-x-0.5 group-hover:scale-105">
              <ArrowRight className="h-4 w-4" />
            </span>
          </>
        )}
      </button>
      <p className="text-xs text-[var(--lp-muted)] text-center">{t("agree")}</p>
    </form>
  )
}
