"use client";

import { Loader2, Link2, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";

type Connection = {
  id: string;
  portalUrl: string;
  status: string;
};

/**
 * Bitrix24 connection card. Unlike the messaging channels (OAuth), Bitrix24
 * uses a simple inbound webhook: the user pastes the full webhook URL from
 * their B24 portal (Разработчикам → Вебхуки → Входящий) and we store it
 * encrypted. No OAuth, no App Review.
 */
export default function Bitrix24Connect() {
  const [webhookUrl, setWebhookUrl] = useState("");
  const [connection, setConnection] = useState<Connection | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function refresh() {
    const { data } = await api.bitrix24.connection.get();
    setConnection(data ?? null);
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: load once on mount
  useEffect(() => {
    refresh().catch(() => {});
  }, []);

  async function connect(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!webhookUrl.trim()) return;
    setLoading(true);
    try {
      const { error: reqError } = await api.bitrix24.connection.post({
        webhookUrl: webhookUrl.trim(),
      });
      if (reqError) {
        setError("invalid_webhook");
        return;
      }
      setWebhookUrl("");
      await refresh();
    } finally {
      setLoading(false);
    }
  }

  async function remove(id: string) {
    await api.bitrix24.connection({ id }).delete();
    setConnection(null);
  }

  return (
    <div className="card-pro rounded-2xl p-6 mb-6">
      <div className="flex items-center gap-3 mb-4">
        <div className="h-10 w-10 rounded-xl bg-[#2fc7f7]/15 grid place-items-center text-[#2fc7f7]">
          <Link2 className="h-5 w-5" strokeWidth={1.5} />
        </div>
        <div>
          <h3 className="font-semibold text-[var(--color-silk)]">
            Bitrix24 CRM
          </h3>
          <p className="text-xs text-[var(--color-muted)]">
            Har bir yangi mijoz avtomatik Bitrix24 CRM ga lider sifatida
            qo'shiladi.
          </p>
        </div>
      </div>

      {connection ? (
        <div className="flex items-center justify-between rounded-lg border border-[var(--color-line)] bg-white/[0.03] px-3 py-2 transition-all duration-300 hover:border-primary/15 hover:bg-white/[0.05]">
          <div className="text-sm text-[var(--color-silk)]">
            {connection.portalUrl}{" "}
            <span className="text-[11px] text-success">· {connection.status}</span>
          </div>
          <button
            type="button"
            onClick={() => remove(connection.id)}
            className="text-[var(--color-muted)] transition-colors duration-300 hover:text-destructive"
            aria-label="O'chirish"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <form onSubmit={connect} className="flex flex-col sm:flex-row gap-2">
          <input
            value={webhookUrl}
            onChange={(e) => setWebhookUrl(e.target.value)}
            placeholder="https://xxx.bitrix24.ru/rest/1/CODE/"
            className="flex-1 h-10 rounded-lg bg-white/[0.02] border border-[var(--color-line)] px-3 py-2 text-sm text-[var(--color-silk)] placeholder:text-[var(--color-muted)]/60 transition-all duration-300 outline-none hover:border-primary/20 focus:border-primary/40 focus:ring-[3px] focus:ring-primary/20 focus:bg-white/[0.04]"
          />
          <button
            type="submit"
            disabled={loading || !webhookUrl.trim()}
            className="h-10 rounded-lg bg-[var(--color-gold)] px-4 py-2 text-sm font-medium text-[var(--color-ink)] transition-all duration-300 hover:bg-[var(--color-gold-soft)] hover:shadow-[0_0_30px_-8px_rgba(242,198,97,0.5)] active:scale-[0.97] disabled:opacity-40 flex items-center gap-2"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Ulash
          </button>
        </form>
      )}

      {error && (
        <p className="text-[11px] text-destructive mt-3">
          Webhook noto'g'ri yoki ulanish amalga oshmadi. URL ni tekshiring.
        </p>
      )}
    </div>
  );
}
