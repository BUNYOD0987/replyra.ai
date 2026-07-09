"use client";

import { Loader2, Instagram, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";

type Account = {
  id: string;
  igUsername: string | null;
  igUserId: string;
  status: string;
};
type Agent = { id: string; name: string };

/**
 * Instagram connection card.
 *
 * Unlike Telegram (paste a token), Instagram connects via Meta OAuth: the
 * "Connect" button redirects to Facebook, which calls back to the API which
 * exchanges the code and stores the account. So here we only (1) request the
 * authorize URL and redirect, and (2) list/remove connected accounts.
 */
export default function InstagramConnect() {
  const [agentId, setAgentId] = useState("");
  const [agents, setAgents] = useState<Agent[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function refresh() {
    const [a, acc] = await Promise.all([
      api.agents.get(),
      api.instagram.accounts.get(),
    ]);
    if (a.data) setAgents(a.data.map((x) => ({ id: x.id, name: x.name })));
    if (acc.data) setAccounts(acc.data as Account[]);
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: load once on mount
  useEffect(() => {
    refresh().catch(() => {});
  }, []);

  async function connect() {
    setError("");
    setLoading(true);
    try {
      // The agent is bound on the OAuth callback side via the account's default
      // agent; for now we pass it through state. The API returns the authorize URL.
      void agentId;
      const { data, error: reqError } = await api.instagram.accounts.post({
        agentId: agentId || undefined,
      });
      if (reqError || !data?.url) {
        setError("oauth_failed");
        return;
      }
      // Redirect the browser to Facebook's consent screen.
      window.location.href = data.url;
    } finally {
      setLoading(false);
    }
  }

  async function remove(id: string) {
    await api.instagram.accounts({ id }).delete();
    await refresh();
  }

  return (
    <div className="card-pro rounded-2xl p-6 mb-6">
      <div className="flex items-center gap-3 mb-4">
        <div className="h-10 w-10 rounded-xl bg-[#E1306C]/15 grid place-items-center text-[#E1306C]">
          <Instagram className="h-5 w-5" strokeWidth={1.5} />
        </div>
        <div>
          <h3 className="font-semibold text-[var(--color-silk)]">
            Instagram Direct
          </h3>
          <p className="text-xs text-[var(--color-muted)]">
            Instagram biznes akkountingizni agentga ulang (Facebook orqali).
          </p>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-2 mb-4">
        <select
          value={agentId}
          onChange={(e) => setAgentId(e.target.value)}
          className="flex-1 rounded-lg bg-white/5 border border-[var(--color-line)] px-3 py-2 text-sm text-[var(--color-silk)]"
        >
          <option value="">Agent tanlang…</option>
          {agents.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={connect}
          disabled={loading}
          className="rounded-lg bg-[var(--color-gold)] px-4 py-2 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-gold-soft)] disabled:opacity-40 flex items-center gap-2"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Instagram ulash
        </button>
      </div>

      {error && (
        <p className="text-[11px] text-red-400/80 mb-3">
          Ulanish amalga oshmadi. Facebook App sozlamalarini tekshiring.
        </p>
      )}

      <div className="space-y-2">
        {accounts.length === 0 && (
          <p className="text-xs text-[var(--color-muted)]">
            Ulangan Instagram akkountlar yo'q.
          </p>
        )}
        {accounts.map((acc) => (
          <div
            key={acc.id}
            className="flex items-center justify-between rounded-lg border border-[var(--color-line)] bg-white/[0.03] px-3 py-2"
          >
            <div className="text-sm text-[var(--color-silk)]">
              @{acc.igUsername ?? "instagram"}{" "}
              <span className="text-[11px] text-[#3ddc84]">· {acc.status}</span>
            </div>
            <button
              type="button"
              onClick={() => remove(acc.id)}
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
