"use client"

import { LifeBuoy, Loader2 } from "lucide-react"
import { useTranslations } from "next-intl"
import { useEffect, useState } from "react"

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3002"

type MyMessage = {
  id: string
  text: string
  status: string
  reply: string | null
  createdAt: string
}

/**
 * «Написать разработчику» в настройках: сообщение уходит в POST /support и
 * появляется в Developer-консоли платформенного админа, а его ответ
 * возвращается сюда же — в историю обращений под формой. Прямой канал
 * вместо почты — владелец пишет, не выходя из продукта.
 */
export default function SupportCard() {
  const t = useTranslations("settingsB")
  const [text, setText] = useState("")
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle")
  const [history, setHistory] = useState<MyMessage[]>([])

  useEffect(() => {
    fetch(`${API}/support/mine`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : []))
      .then(setHistory)
      .catch(() => {})
  }, [])

  async function send() {
    const body = text.trim()
    if (body.length < 3) return
    setState("sending")
    try {
      const res = await fetch(`${API}/support`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: body }),
      })
      if (!res.ok) throw new Error(String(res.status))
      const { id } = (await res.json()) as { id?: string }
      setHistory((h) => [
        {
          id: id ?? crypto.randomUUID(),
          text: body,
          status: "new",
          reply: null,
          createdAt: new Date().toISOString(),
        },
        ...h,
      ])
      setText("")
      setState("sent")
    } catch {
      setState("error")
    }
  }

  return (
    <section className="rounded-2xl border bg-card shadow-xs p-6">
      <div className="mb-2 flex items-center gap-2">
        <LifeBuoy className="h-4 w-4 text-primary" strokeWidth={1.5} />
        <h3 className="text-base font-semibold text-foreground">{t("supportTitle")}</h3>
      </div>
      <p className="mb-4 text-sm text-muted-foreground">{t("supportDesc")}</p>

      <textarea
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          if (state === "sent" || state === "error") setState("idle")
        }}
        rows={4}
        maxLength={2000}
        placeholder={t("supportPlaceholder")}
        className="w-full resize-y rounded-lg border border-input bg-background px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />

      <div className="mt-3 flex items-center gap-3">
        <button
          type="button"
          onClick={send}
          disabled={state === "sending" || text.trim().length < 3}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-40"
        >
          {state === "sending" && <Loader2 className="h-4 w-4 animate-spin" />}
          {t("supportSend")}
        </button>
        {state === "sent" && <span className="text-sm text-success">{t("supportSent")}</span>}
        {state === "error" && (
          <span className="text-sm text-destructive">{t("supportError")}</span>
        )}
      </div>

      {history.length > 0 && (
        <div className="mt-6 border-t pt-4">
          <h4 className="mb-3 text-sm font-medium text-muted-foreground">
            {t("supportHistory")}
          </h4>
          <ul className="space-y-4">
            {history.map((m) => (
              <li key={m.id} className="text-sm">
                <div className="flex items-baseline gap-2">
                  <span className="tabular-nums text-xs text-muted-foreground">
                    {new Date(m.createdAt).toLocaleDateString("ru-RU")}
                  </span>
                  <p className="min-w-0 flex-1 whitespace-pre-wrap break-words text-foreground">
                    {m.text}
                  </p>
                </div>
                {m.reply ? (
                  <div className="mt-2 ml-4 rounded-lg border-l-2 border-primary bg-primary/5 px-3 py-2">
                    <div className="mb-0.5 text-[11px] font-semibold uppercase tracking-wider text-primary">
                      {t("supportReplyFrom")}
                    </div>
                    <p className="whitespace-pre-wrap break-words text-foreground">{m.reply}</p>
                  </div>
                ) : (
                  <div className="mt-1 ml-4 text-xs text-muted-foreground">
                    {t("supportAwaiting")}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
