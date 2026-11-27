"use client"

import { api } from "@/lib/api"
import { Loader2, Send } from "lucide-react"
import { useTranslations } from "next-intl"
import { useEffect, useState } from "react"

/**
 * Рассылка клиентам Telegram: текст получают все, кто хоть раз писал боту.
 * Ставим в очередь через тот же outbound-воркер, что и ответы оператора, —
 * скорость разрулит его rate-limit. До отправки показываем сколько их.
 */
export default function BroadcastDialog() {
  const t = useTranslations("conversationsB.broadcast")
  const [open, setOpen] = useState(false)
  const [text, setText] = useState("")
  const [count, setCount] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState("")

  useEffect(() => {
    if (!open) return
    setResult("")
    void api.broadcast.preview
      .get()
      .then(({ data }) =>
        setCount(data && "count" in data ? (data as { count: number }).count : null),
      )
      .catch(() => setCount(null))
  }, [open])

  async function send() {
    if (busy || text.trim().length < 2) return
    setBusy(true)
    setResult("")
    try {
      const { data, error } = await api.broadcast.send.post({ text: text.trim() })
      if (error || !data || "error" in data) {
        const message = data && "error" in data ? String(data.error) : t("errSend")
        setResult(message)
        return
      }
      setResult(t("sent", { n: (data as { sent: number }).sent }))
      setText("")
    } catch {
      setResult(t("errSend"))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex h-10 items-center gap-2 rounded-[12px] border border-border bg-card px-4 text-sm font-bold text-foreground transition-colors hover:border-foreground/30"
      >
        <Send className="h-4 w-4" />
        {t("button")}
      </button>

      {open ? (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur-sm"
          onClick={(e) => e.target === e.currentTarget && setOpen(false)}
          onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
        >
          <div className="w-full max-w-md rounded-[20px] border border-border bg-card p-5 shadow-lg">
            <h3 className="text-lg font-extrabold tracking-[-0.02em] text-foreground">
              {t("title")}
            </h3>
            <p className="mt-1.5 text-sm leading-normal text-muted-foreground">
              {t("hint", { n: count ?? "…" })}
            </p>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={4}
              maxLength={3000}
              placeholder={t("placeholder")}
              className="mt-3 w-full resize-none rounded-[14px] border border-border bg-background px-3.5 py-3 text-sm leading-relaxed outline-none transition-colors focus:border-ring focus:ring-2 focus:ring-ring/25"
            />
            {result ? (
              <p className="mt-2 rounded-[12px] bg-muted px-3 py-2 text-sm text-foreground/80">
                {result}
              </p>
            ) : null}
            <div className="mt-4 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-[12px] border border-border px-4 py-2.5 text-sm font-bold text-foreground/75 transition-colors hover:bg-muted"
              >
                {t("close")}
              </button>
              <button
                type="button"
                onClick={() => void send()}
                disabled={busy || text.trim().length < 2}
                className="inline-flex items-center gap-2 rounded-[12px] bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground transition-opacity disabled:opacity-40"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                {t("send")}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  )
}
