"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/routing";
import FormField from "@/components/app/FormField";
import { Loader2, ArrowRight } from "lucide-react";
import type { Agent } from "@linza/db/schema";
import { api } from "@/lib/api";
import { toDbTemperature, toSliderTemperature } from "@/lib/temperature";

type Props = {
  agent?: Agent; // present when editing
};

export default function AgentForm({ agent }: Props) {
  const t = useTranslations("agents");
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setLoading(true);

    const fd = new FormData(e.currentTarget);
    const payload = {
      name: fd.get("name") as string,
      language: fd.get("language") as string,
      tone: fd.get("tone") as string,
      systemPrompt: fd.get("systemPrompt") as string,
      temperature: toDbTemperature(Number(fd.get("temperature"))), // 0-1 → 0-100 int
    };

    try {
      const { error: reqError } = agent
        ? await api.agents({ id: agent.id }).put(payload)
        : await api.agents.post(payload);
      if (reqError) {
        setError(t("errors.generic"));
        setLoading(false);
        return;
      }
      router.push("/app/agents");
      router.refresh();
    } catch {
      setError("Error");
      setLoading(false);
    }
  }

  const temp = agent ? toSliderTemperature(agent.temperature) : 0.7;

  return (
    <form onSubmit={onSubmit} className="card-pro rounded-2xl p-6 space-y-5">
      <FormField
        name="name"
        label={t("fields.name")}
        placeholder={t("fields.namePlaceholder")}
        defaultValue={agent?.name}
        required
      />

      <div className="grid sm:grid-cols-2 gap-5">
        <div className="space-y-1.5">
          <label htmlFor="agent-language" className="block text-xs font-medium text-[var(--color-silk)]/80 uppercase tracking-wider">
            {t("fields.language")}
          </label>
          <select
            id="agent-language"
            name="language"
            defaultValue={agent?.language ?? "uz"}
            className="w-full rounded-xl bg-white/[0.03] border border-[var(--color-line)] px-4 py-3 text-sm text-[var(--color-silk)] focus:outline-none focus:border-[var(--color-gold)]/60"
          >
            <option value="uz">O'zbek (lotin)</option>
            <option value="ru">Русский</option>
            <option value="en">English</option>
          </select>
        </div>
        <div className="space-y-1.5">
          <label htmlFor="agent-tone" className="block text-xs font-medium text-[var(--color-silk)]/80 uppercase tracking-wider">
            {t("fields.tone")}
          </label>
          <select
            id="agent-tone"
            name="tone"
            defaultValue={agent?.tone ?? "friendly"}
            className="w-full rounded-xl bg-white/[0.03] border border-[var(--color-line)] px-4 py-3 text-sm text-[var(--color-silk)] focus:outline-none focus:border-[var(--color-gold)]/60"
          >
            <option value="friendly">{t("fields.toneFriendly")}</option>
            <option value="formal">{t("fields.toneFormal")}</option>
            <option value="neutral">{t("fields.toneNeutral")}</option>
          </select>
        </div>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="agent-prompt" className="block text-xs font-medium text-[var(--color-silk)]/80 uppercase tracking-wider">
          {t("fields.prompt")}
        </label>
        <textarea
          id="agent-prompt"
          name="systemPrompt"
          rows={5}
          defaultValue={agent?.systemPrompt ?? ""}
          placeholder={t("fields.promptPlaceholder")}
          className="w-full rounded-xl bg-white/[0.03] border border-[var(--color-line)] px-4 py-3 text-sm text-[var(--color-silk)] placeholder:text-[var(--color-muted)]/60 focus:outline-none focus:border-[var(--color-gold)]/60 resize-none"
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="agent-temperature" className="block text-xs font-medium text-[var(--color-silk)]/80 uppercase tracking-wider">
          {t("fields.temperature")} — <span id="temp-val">{temp.toFixed(1)}</span>
        </label>
        <input
          id="agent-temperature"
          name="temperature"
          type="range"
          min="0"
          max="1"
          step="0.1"
          defaultValue={temp}
          onChange={(e) => {
            const el = document.getElementById("temp-val");
            if (el) el.textContent = Number(e.target.value).toFixed(1);
          }}
          className="w-full accent-[var(--color-gold)]"
        />
      </div>

      {error && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/[0.06] px-3 py-2 text-sm text-destructive">
          {error}
        </div>
      )}

      <div className="flex justify-end gap-3 pt-2">
        <button
          type="button"
          onClick={() => router.push("/app/agents")}
          className="rounded-full border border-[var(--color-line)] px-5 py-2.5 text-sm text-[var(--color-silk)] hover:bg-white/5 transition-colors"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={loading}
          className="group flex items-center gap-2 rounded-full bg-[var(--color-gold)] px-5 py-2.5 text-sm font-semibold text-[var(--color-ink)] hover:bg-[var(--color-gold-soft)] transition-colors disabled:opacity-60"
        >
          {loading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <>
              {agent ? "Save" : t("create")}
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </>
          )}
        </button>
      </div>
    </form>
  );
}
