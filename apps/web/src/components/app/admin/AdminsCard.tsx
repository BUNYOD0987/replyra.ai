"use client"

import { useTranslations } from "next-intl"
import { useCallback, useEffect, useState } from "react"
import ConfirmDialog from "./ConfirmDialog"

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3002"

// Та же проверка, что в API (modules/admins): опечатку ловим до запроса, а
// не отвечаем на неё «попробуйте ещё раз» — повтор тут не поможет никогда.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

type AdminRow = { email: string; grantedBy: string; createdAt: string }

function fmtDate(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime())
    ? "—"
    : `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.${d.getFullYear()}`
}

/**
 * Управление support-админами. Только developer видит эту карточку (рендерится
 * внутри AdminPanel, который загейчен на developer). Добавляет/убирает по email;
 * список — из platform_admins.
 */
export default function AdminsCard() {
  const t = useTranslations("adminB")
  const [admins, setAdmins] = useState<AdminRow[]>([])
  const [email, setEmail] = useState("")
  const [busy, setBusy] = useState(false)
  const [addError, setAddError] = useState("")
  const [removeTarget, setRemoveTarget] = useState<string | null>(null)
  const [removeOpen, setRemoveOpen] = useState(false)
  const [removing, setRemoving] = useState(false)
  const [removeError, setRemoveError] = useState(false)

  // useCallback, чтобы load можно было честно указать в зависимостях эффекта:
  // обычная функция пересоздаётся каждый рендер, и линтер справедливо ругался.
  // Зависимостей у неё нет (API — модульная константа, setAdmins стабилен),
  // поэтому пустой массив здесь означает «ссылка не меняется никогда», а не
  // «мы решили не перечислять зависимости».
  const load = useCallback(async () => {
    try {
      const res = await fetch(`${API}/admin/admins`, { credentials: "include" })
      if (!res.ok) return
      setAdmins((await res.json()) as AdminRow[])
    } catch {
      // тихо: карточка вспомогательная, не роняем консоль
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  async function add() {
    const value = email.trim()
    if (!value) return
    if (!EMAIL_RE.test(value)) {
      setAddError(t("adminInvalidEmail"))
      return
    }
    setBusy(true)
    try {
      const res = await fetch(`${API}/admin/admins`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: value }),
      })
      if (res.ok) {
        setEmail("")
        setAddError("")
        await load()
      } else {
        // Раньше отказ проходил бесшумно: поле оставалось заполненным, а
        // владелец считал, что админ добавлен.
        // Причины различаем: «попробуйте ещё раз» уместно только для сбоя, а
        // на неверный адрес или незарегистрированного человека повтор даст то
        // же самое. 422 — адрес не прошёл схему запроса (слишком короткий).
        const payload = (await res.json().catch(() => null)) as { error?: string } | null
        setAddError(
          payload?.error === "user_not_registered"
            ? t("adminNotRegistered")
            : payload?.error === "invalid_email" || res.status === 422
              ? t("adminInvalidEmail")
              : t("addAdminError"),
        )
      }
    } catch {
      setAddError(t("addAdminError"))
      // оставляем ввод — можно повторить
    } finally {
      setBusy(false)
    }
  }

  /** Снять права — только после подтверждения в диалоге. Неудача остаётся
   * в диалоге: раньше отказ проходил молча, и админ оставался в списке. */
  async function remove() {
    if (!removeTarget) return
    setRemoving(true)
    setRemoveError(false)
    try {
      const res = await fetch(`${API}/admin/admins/${encodeURIComponent(removeTarget)}`, {
        method: "DELETE",
        credentials: "include",
      })
      if (!res.ok) {
        setRemoveError(true)
        return
      }
      await load()
      setRemoveOpen(false)
    } catch {
      setRemoveError(true)
    } finally {
      setRemoving(false)
    }
  }

  return (
    <div className="rounded-[20px] border bg-card">
      <div className="border-b px-6 py-4">
        <h2 className="text-lg font-extrabold tracking-[-0.02em] text-foreground">
          {t("adminsTitle")}
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">{t("adminsDesc")}</p>
      </div>

      <div className="flex gap-2 px-6 py-4">
        <input
          type="email"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value)
            setAddError("")
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") add()
          }}
          placeholder={t("adminsPlaceholder")}
          className="flex-1 rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        <button
          type="button"
          onClick={add}
          disabled={busy || !email.trim()}
          className="shrink-0 inline-flex h-11 items-center justify-center gap-2 rounded-full bg-primary px-5 text-[15px] font-bold text-primary-foreground transition-colors hover:bg-primary/85 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50"
        >
          {busy ? "…" : t("adminsAdd")}
        </button>
      </div>

      {addError && (
        <p role="alert" className="px-6 pb-3 -mt-2 text-xs text-destructive">
          {addError}
        </p>
      )}

      {admins.length === 0 ? (
        <p className="px-6 pb-6 text-sm text-muted-foreground">{t("adminsEmpty")}</p>
      ) : (
        <ul className="divide-y border-t">
          {admins.map((a) => (
            <li key={a.email} className="flex items-center gap-3 px-6 py-3 text-sm">
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium text-foreground">{a.email}</div>
                <div className="text-xs text-muted-foreground">
                  {a.grantedBy} · {fmtDate(a.createdAt)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setRemoveTarget(a.email)
                  setRemoveError(false)
                  setRemoveOpen(true)
                }}
                className="shrink-0 rounded-md border border-destructive/40 px-2.5 py-1 text-xs font-medium text-destructive hover:bg-destructive/10"
              >
                {t("adminsRemove")}
              </button>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={removeOpen}
        title={t("adminRemoveTitle")}
        description={t("adminRemoveDesc", { email: removeTarget ?? "" })}
        confirmLabel={t("adminsRemove")}
        destructive
        busy={removing}
        error={removeError ? t("actionFailed") : null}
        onConfirm={() => void remove()}
        onCancel={() => setRemoveOpen(false)}
      />
    </div>
  )
}
