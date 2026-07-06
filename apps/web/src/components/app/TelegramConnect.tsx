"use client";

import { Loader2, Send, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";

type Bot = { id: string; botUsername: string | null; status: string };
type Agent = { id: string; name: string };

export default function TelegramConnect() {
  const [token, setToken] = useState("");
  const [agentId, setAgentId] = useState("");
  const [agents, setAgents] = useState<Agent[]>([]);
  const [bots, setBots] = useState<Bot[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function refresh() {
    const [a, b] = await Promise.all([api.agents.get(), api.telegram.bots.get()]);
    if (a.data) setAgents(a.data.map((x) => ({ id: x.id, name: x.name })));
    if (b.data) setBots(b.data as Bot[]);
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: load once on mount
  useEffect(() => {
    refresh().catch(() => {});
  }, []);

  async function connect(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!token.trim()) return;
    setLoading(true);
    try {
      const { error: reqError } = await api.telegram.bots.post({
        token: token.trim(),
        agentId: agentId || null,
      });
      if (reqError) {
        setError("invalid_token");
        return;
      }
      setToken("");
      await refresh();
    } finally {
      setLoading(false);
    }
  }

  async function remove(id: string) {
    await api.telegram.bots({ id }).delete();
    await refresh();
  }

  return (
    <div className="card-pro rounded-2xl p-6 mb-6">
      <div className="flex items-center gap-3 mb-4">
        <div className="h-10 w-10 rounded-xl bg-[#229ED9]/15 grid place-items-center text-[#229ED9]">
          <Send className="h-5 w-5" strokeWidth={1.5} />
        </div>
        <div>
          <h3 className="font-semibold text-[var(--color-silk)]">Telegram bot</h3>
          <p className="text-xs text-[var(--color-muted)]">
            Bot tokenini @BotFather'dan oling va agentga ulang.
          </p>
        </div>
      </div>

      <form onSubmit={connect} className="flex flex-col sm:flex-row gap-2 mb-4">
        <input
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder="Bot token (123456:ABC-...)"
          className="flex-1 rounded-lg bg-white/5 border border-[var(--color-line)] px-3 py-2 text-sm text-[var(--color-silk)] placeholder:text-[var(--color-muted)]/60 focus:outline-none focus:border-[var(--color-gold)]/60"
        />
        <select
          value={agentId}
          onChange={(e) => setAgentId(e.target.value)}
          className="rounded-lg bg-white/5 border border-[var(--color-line)] px-3 py-2 text-sm text-[var(--color-silk)]"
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
          className="rounded-lg bg-[var(--color-gold)] px-4 py-2 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-gold-soft)] disabled:opacity-40 flex items-center gap-2"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Ulash
        </button>
      </form>

      {error && (
        <p className="text-[11px] text-red-400/80 mb-3">
          Token noto'g'ri yoki bot ulanmadi. Qayta urinib ko'ring.
        </p>
      )}

      <div className="space-y-2">
        {bots.length === 0 && (
          <p className="text-xs text-[var(--color-muted)]">Ulangan botlar yo'q.</p>
        )}
        {bots.map((b) => (
          <div
            key={b.id}
            className="flex items-center justify-between rounded-lg border border-[var(--color-line)] bg-white/[0.03] px-3 py-2"
          >
            <div className="text-sm text-[var(--color-silk)]">
              @{b.botUsername ?? "bot"}{" "}
              <span className="text-[11px] text-[#3ddc84]">· {b.status}</span>
            </div>
            <button
              type="button"
              onClick={() => remove(b.id)}
              className="text-[var(--color-muted)] hover:text-red-400"
              aria-label="O'chirish"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
