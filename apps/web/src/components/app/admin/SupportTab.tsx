"use client"

import { useTranslations } from "next-intl"
import type { Dispatch, SetStateAction } from "react"
import type { SupportMsg } from "./admin-types"

function fmtDate(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime())
    ? "—"
    : `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.${d.getFullYear()}`
}

/**
 * Презентационная секция обращений владельцев («написать разработчику»).
 * Данные и колбэки приходят через props — компонент ничего не грузит сам,
 * поэтому переиспользуется и в developer-, и в support-консоли.
 */
export default function SupportTab({
  items,
  replyDrafts,
  setReplyDrafts,
  replyOpenId,
  setReplyOpenId,
  replyingId,
  onMarkRead,
  onReply,
}: {
  items: SupportMsg[]
  replyDrafts: Record<string, string>
  setReplyDrafts: Dispatch<SetStateAction<Record<string, string>>>
  replyOpenId: string | null
  setReplyOpenId: Dispatch<SetStateAction<string | null>>
  replyingId: string | null
  onMarkRead: (id: string) => void
  onReply: (id: string) => void
}) {
  const t = useTranslations("adminB")
  const newSupport = items.filter((m) => m.status === "new").length

  return (
    <div className="rounded-[20px] border bg-card">
      <div className="flex items-center gap-2 border-b px-6 py-4">
        <h2 className="text-lg font-extrabold tracking-[-0.02em] text-foreground">
          {t("supportTitle")}
        </h2>
        {newSupport > 0 && (
          <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-bold text-primary-foreground">
            {newSupport}
          </span>
        )}
      </div>
      {items.length === 0 ? (
        <p className="px-6 py-8 text-center text-sm text-muted-foreground">{t("supportEmpty")}</p>
      ) : (
        <ul className="divide-y">
          {items.map((m) => (
            <li key={m.id} className="px-6 py-3 text-sm">
              <div className="flex items-start gap-3">
                <span className="w-32 shrink-0 pt-0.5 tabular-nums text-xs text-muted-foreground">
                  {fmtDate(m.createdAt)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-xs text-muted-foreground">
                    {m.email}
                    {m.workspaceName ? ` · ${m.workspaceName}` : ""}
                  </div>
                  <p className="mt-0.5 whitespace-pre-wrap break-words text-foreground">{m.text}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {!m.reply && (
                    <button
                      type="button"
                      onClick={() => setReplyOpenId(replyOpenId === m.id ? null : m.id)}
                      className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-primary px-5 text-[15px] font-bold text-primary-foreground transition-colors hover:bg-primary/85 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50"
                    >
                      {t("supportReply")}
                    </button>
                  )}
                  {m.status === "new" ? (
                    <button
                      type="button"
                      onClick={() => onMarkRead(m.id)}
                      className="rounded-md border border-primary/40 px-2.5 py-1 text-xs font-medium text-primary hover:bg-primary/10"
                    >
                      {t("supportMarkRead")}
                    </button>
                  ) : (
                    <span className="text-xs text-muted-foreground">
                      {m.status === "replied" ? t("supportReplied") : t("supportRead")}
                    </span>
                  )}
                </div>
              </div>

              {m.reply && (
                <div className="mt-2 ml-35 rounded-lg border-l-2 border-primary bg-secondary px-3 py-2">
                  <p className="whitespace-pre-wrap break-words text-foreground">{m.reply}</p>
                </div>
              )}

              {replyOpenId === m.id && !m.reply && (
                <div className="mt-2 ml-35 flex gap-2">
                  <textarea
                    value={replyDrafts[m.id] ?? ""}
                    onChange={(e) => setReplyDrafts((d) => ({ ...d, [m.id]: e.target.value }))}
                    rows={2}
                    maxLength={2000}
                    placeholder={t("supportReplyPlaceholder")}
                    className="flex-1 resize-y rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                  <button
                    type="button"
                    onClick={() => onReply(m.id)}
                    disabled={replyingId === m.id || !(replyDrafts[m.id] ?? "").trim()}
                    className="self-end inline-flex h-11 items-center justify-center gap-2 rounded-full bg-primary px-5 text-[15px] font-bold text-primary-foreground transition-colors hover:bg-primary/85 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50"
                  >
                    {replyingId === m.id ? "…" : t("supportSendReply")}
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
