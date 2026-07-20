"use client"

import FormField from "@/components/app/FormField"
import { authClient } from "@/lib/auth-client"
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
      setState("error")
      return
    }
    setState("saved")
    router.refresh()
  }

  return (
    <section className="rounded-2xl border bg-card shadow-xs p-6">
      <h3 className="text-base font-semibold text-foreground mb-5">{t("profile")}</h3>
      <div className="grid sm:grid-cols-2 gap-4">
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
      <div className="flex items-center justify-end gap-3 mt-5">
        {state === "saved" && (
          <span className="flex items-center gap-1.5 text-xs text-success">
            <Check className="h-3.5 w-3.5" /> {t("saved")}
          </span>
        )}
        {state === "error" && <span className="text-xs text-destructive">{t("saveError")}</span>}
        <button
          type="button"
          onClick={save}
          disabled={state === "saving" || !value.trim() || value.trim() === name}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-40"
        >
          {state === "saving" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {t("save")}
        </button>
      </div>
    </section>
  )
}
