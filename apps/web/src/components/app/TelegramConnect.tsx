"use client"

import { api } from "@/lib/api"
import { Loader2, Send, Trash2 } from "lucide-react"
import { useEffect, useState } from "react"

type Bot = { id: string; botUsername: string | null; status: string }
type Agent = { id: string; name: string }

/** The API distinguishes these; showing one generic message for all of them
 *  sent people to re-check a token that was never the problem. */
const ERROR_TEXT: Record<string, string> = {
  invalid_token: "Token noto'g'ri. @BotFather'dan tokenni tekshirib, qayta nusxalang.",
  setwebhook_failed:
    "Token to'g'ri, lekin Telegram webhook'ni ro'yxatdan o'tkaza olmadik. " +
    "Server manzili ochiq (HTTPS) ekanini tekshiring va qayta urinib ko'ring.",
  connect_failed: "Botni ulab bo'lmadi. Qayta urinib ko'ring.",
}

export default function TelegramConnect() {
  const [token, setToken] = useState("")
  const [agentId, setAgentId] = useState("")
  const [agents, setAgents] = useState<Agent[]>([])
  const [bots, setBots] = useState<Bot[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")

  async function refresh() {
    const [a, b] = await Promise.all([api.agents.get(), api.telegram.bots.get()])
    if (a.data) setAgents(a.data.map((x) => ({ id: x.id, name: x.name })))
    if (b.data) setBots(b.data as Bot[])
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: load once on mount
  useEffect(() => {
    refresh().catch(() => {})
  }, [])

  async function connect(e: React.FormEvent) {
    e.preventDefault()
    setError("")
    if (!token.trim()) return
    setLoading(true)
    try {
      const { error: reqError } = await api.telegram.bots.post({
        token: token.trim(),
        agentId: agentId || null,
      })
      if (reqError) {
        const code = (reqError.value as { error?: string } | undefined)?.error
        setError(ERROR_TEXT[code ?? ""] ?? ERROR_TEXT.connect_failed)
        return
      }
      setToken("")
      await refresh()
    } finally {
      setLoading(false)
    }
  }

  async function remove(id: string) {
    setError("")
    const { error: reqError } = await api.telegram.bots({ id }).delete()
    if (reqError) {
      setError("Botni o'chirib bo'lmadi. Qayta urinib ko'ring.")
      return
    }
    await refresh()
  }

  return (
    <div className="rounded-2xl border bg-card shadow-xs p-6 mb-6">
      <div className="flex items-center gap-3 mb-4">
        <div className="h-10 w-10 rounded-xl bg-[#229ED9]/15 grid place-items-center text-[#229ED9]">
          <Send className="h-5 w-5" strokeWidth={1.5} />
        </div>
        <div>
          <h3 className="font-semibold text-foreground">Telegram bot</h3>
          <p className="text-xs text-muted-foreground">
            Bot tokenini @BotFather'dan oling va agentga ulang.
          </p>
        </div>
      </div>

      <form onSubmit={connect} className="flex flex-col sm:flex-row gap-2 mb-4">
        <input
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder="Bot token (123456:ABC-...)"
          className="flex-1 h-10 rounded-lg bg-accent/50 border border-border px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground/60 transition-all duration-300 outline-none hover:border-primary/20 focus:border-primary/40 focus:ring-[3px] focus:ring-primary/20 focus:bg-accent"
        />
        <select
          value={agentId}
          onChange={(e) => setAgentId(e.target.value)}
          className="h-10 rounded-lg bg-accent/50 border border-border px-3 py-2 text-sm text-foreground transition-all duration-300 outline-none hover:border-primary/20 focus:border-primary/40 cursor-pointer"
        >
          <option value="">Agent tanlang…</option>
          {agents.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
        <button
          type="submit"
          disabled={loading || !token.trim() || !agentId}
          className="h-10 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-all duration-300 hover:bg-primary/90 active:scale-[0.97] disabled:opacity-40 flex items-center gap-2"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Ulash
        </button>
      </form>

      {error && <p className="text-[11px] text-destructive mb-3">{error}</p>}

      <div className="space-y-2">
        {bots.length === 0 && <p className="text-xs text-muted-foreground">Ulangan botlar yo'q.</p>}
        {bots.map((b) => (
          <div
            key={b.id}
            className="flex items-center justify-between rounded-lg border border-border bg-accent/50 px-3 py-2 transition-all duration-300 hover:border-primary/15 hover:bg-accent"
          >
            <div className="text-sm text-foreground">
              @{b.botUsername ?? "bot"}{" "}
              <span
                className={`text-[11px] ${b.status === "active" ? "text-success" : "text-destructive"}`}
              >
                · {b.status}
              </span>
            </div>
            <button
              type="button"
              onClick={() => remove(b.id)}
              className="text-muted-foreground transition-colors duration-300 hover:text-destructive"
              aria-label="O'chirish"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  )
}
