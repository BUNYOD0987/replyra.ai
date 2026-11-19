"use client"

import { useFormatter, useTranslations } from "next-intl"
import { type FormEvent, useCallback, useEffect, useState } from "react"

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3002"

type Invite = {
  code: string
  note: string | null
  email: string | null
  expiresAt: string
  usedAt: string | null
  createdAt: string
}

/**
 * Приглашения на регистрацию, пока она закрыта.
 *
 * Закрытая регистрация была тупиком: договорились с клиентом в Telegram, а
 * аккаунт ему создать нечем. Здесь — одноразовая ссылка: создал, скопировал,
 * отправил клиенту. Ссылка живёт неделю и пускает одну регистрацию.
 */
export default function InvitesCard() {
  const t = useTranslations("adminB")
  const format = useFormatter()
  const [invites, setInvites] = useState<Invite[]>([])
  const [busy, setBusy] = useState(false)
  const [fresh, setFresh] = useState<string | null>(null)
  const [copied, setCopied] = useState<string | null>(null)
  const [error, setError] = useState(false)

  const linkOf = (code: string) => `${window.location.origin}/signup?invite=${code}`

  const load = useCallback(async () => {
    try {
      const res = await fetch(`${API}/admin/invites`, { credentials: "include" })
      if (res.ok) setInvites((await res.json()) as Invite[])
    } catch {
      // тихо: карточка не должна ронять страницу
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const f = new FormData(form)
    setBusy(true)
    setError(false)
    try {
      const res = await fetch(`${API}/admin/invites`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          note: String(f.get("note") ?? ""),
          email: String(f.get("email") ?? ""),
        }),
      })
      if (!res.ok) throw new Error(String(res.status))
      const row = (await res.json()) as Invite
      form.reset()
      setFresh(row.code)
      await copy(row.code)
      await load()
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }

  async function copy(code: string) {
    try {
      await navigator.clipboard.writeText(linkOf(code))
      setCopied(code)
    } catch {
      setCopied(null)
    }
  }

  const status = (i: Invite) =>
    i.usedAt
      ? t("invitesUsed")
      : new Date(i.expiresAt) < new Date()
        ? t("invitesExpired")
        : t("invitesActive")

  return (
    <div className="rounded-[20px] border bg-card">
      <div className="border-b px-6 py-4">
        <h2 className="text-lg font-extrabold tracking-[-0.02em] text-foreground">
          {t("invitesTitle")}
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">{t("invitesDesc")}</p>
      </div>

      <form onSubmit={create} className="flex flex-wrap items-end gap-3 border-b px-6 py-4">
        <label className="flex min-w-0 flex-1 basis-48 flex-col gap-1 text-xs text-muted-foreground">
          {t("invitesNote")}
          <input
            id="invite-note"
            name="note"
            maxLength={200}
            placeholder={t("invitesNotePh")}
            className="h-10 rounded-lg border bg-background px-3 text-sm text-foreground"
          />
        </label>
        <label className="flex min-w-0 flex-1 basis-48 flex-col gap-1 text-xs text-muted-foreground">
          {t("invitesEmail")}
          <input
            id="invite-email"
            name="email"
            type="email"
            maxLength={200}
            placeholder={t("invitesEmailPh")}
            className="h-10 rounded-lg border bg-background px-3 text-sm text-foreground"
          />
        </label>
        <button
          type="submit"
          disabled={busy}
          className="inline-flex h-10 shrink-0 items-center justify-center rounded-full bg-primary px-5 text-sm font-bold text-primary-foreground transition-colors hover:bg-primary/85 disabled:opacity-50"
        >
          {t("invitesCreate")}
        </button>
        {error && <p className="w-full text-xs text-destructive">{t("invitesError")}</p>}
      </form>

      {fresh && (
        <div className="flex flex-wrap items-center gap-3 border-b bg-primary/5 px-6 py-3 text-sm">
          <code className="min-w-0 flex-1 break-all text-foreground">{linkOf(fresh)}</code>
          <span className="text-xs text-muted-foreground">
            {copied === fresh ? t("invitesCopied") : t("invitesCopyHint")}
          </span>
        </div>
      )}

      {invites.length === 0 ? (
        <p className="px-6 py-4 text-sm text-muted-foreground">{t("invitesEmpty")}</p>
      ) : (
        <ul className="divide-y">
          {invites.map((i) => (
            <li key={i.code} className="flex flex-wrap items-center gap-3 px-6 py-3 text-sm">
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium text-foreground">
                  {i.note || i.email || t("invitesNoNote")}
                </div>
                <div className="text-xs text-muted-foreground">
                  {status(i)} ·{" "}
                  {format.dateTime(new Date(i.createdAt), { day: "2-digit", month: "2-digit" })}
                  {i.email && i.note ? ` · ${i.email}` : ""}
                </div>
              </div>
              {!i.usedAt && new Date(i.expiresAt) > new Date() && (
                <button
                  type="button"
                  onClick={() => void copy(i.code)}
                  className="shrink-0 rounded-lg border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent"
                >
                  {copied === i.code ? t("invitesCopied") : t("invitesCopy")}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
