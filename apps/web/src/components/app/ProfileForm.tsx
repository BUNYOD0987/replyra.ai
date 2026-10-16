"use client"

import FormField from "@/components/app/FormField"
import { authClient } from "@/lib/auth-client"
import { reportSessionExpired } from "@/lib/session-expiry"
import { Check, Loader2 } from "lucide-react"
import { useTranslations } from "next-intl"
import { useRouter } from "next/navigation"
import { useState } from "react"

/**
 * Profile editing that actually saves.
 *
 * The Save button here used to be a bare `<button type="button">` with no
 * handler: every edit was silently discarded, which is worse than no form at
 * all — the user believes the change was stored.
 *
 * Email is shown read-only on purpose. Changing it is an identity change that
 * better-auth gates behind a verification flow this product has not built yet;
 * a field that pretends otherwise would be the same lie in a new place.
 */
export default function ProfileForm({ name, email }: { name: string; email: string }) {
  const t = useTranslations("settingsB")
  const router = useRouter()
  const [value, setValue] = useState(name)
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle")

  async function save() {
    if (!value.trim() || value.trim() === name) return
    setState("saving")
    const { error } = await authClient.updateUser({ name: value.trim() })
    if (error) {
      // Сессия кончилась — «попробуйте ещё раз» не поможет: скажет плашка
      // «войдите снова» (SessionExpiredNotice). Клиент better-auth мимо
      // lib/api.ts, поэтому сообщаем сами.
      if (error.status === 401) reportSessionExpired()
      setState("error")
      return
    }
    setState("saved")
    router.refresh()
  }

  return (
    <section className="rounded-[20px] border bg-card p-5 sm:p-6">
      <h3 className="mb-5 text-lg font-extrabold tracking-[-0.02em] text-foreground">
        {t("profile")}
      </h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <FormField
          name="name"
          label={t("name")}
          value={value}
          onChange={(e) => {
            setValue(e.target.value)
            setState("idle")
          }}
        />
        <FormField name="email" label={t("email")} type="email" value={email} readOnly disabled />
      </div>
      <div className="mt-5 flex flex-row-reverse items-center justify-end gap-3">
        {state === "saved" && (
          <span className="flex items-center gap-1.5 text-xs text-success">
            <Check className="h-3.5 w-3.5" /> {t("saved")}
          </span>
        )}
        {state === "error" && (
          <span role="alert" className="text-xs text-destructive">
            {t("saveError")}
          </span>
        )}
        <button
          type="button"
          onClick={save}
          disabled={state === "saving" || !value.trim() || value.trim() === name}
          className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-primary px-5 text-[15px] font-bold text-primary-foreground transition-colors hover:bg-primary/85 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50"
        >
          {state === "saving" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {t("save")}
        </button>
      </div>
    </section>
  )
}
