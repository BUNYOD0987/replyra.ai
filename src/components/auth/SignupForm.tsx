"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/routing";
import FormField from "@/components/app/FormField";
import { Loader2, ArrowRight } from "lucide-react";

export default function SignupForm() {
  const t = useTranslations("auth");
  const router = useRouter();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password }),
      });
      const data = await res.json();

      if (!res.ok) {
        setError(t(`errors.${data.error ?? "generic"}`));
        setLoading(false);
        return;
      }
      router.push("/app/dashboard");
      router.refresh();
    } catch {
      setError(t("errors.generic"));
      setLoading(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <FormField
        name="name"
        type="text"
        label={t("name")}
        placeholder={t("namePlaceholder")}
        value={name}
        onChange={(e) => setName(e.target.value)}
        required
        autoComplete="name"
      />
      <FormField
        name="email"
        type="email"
        label={t("email")}
        placeholder={t("emailPlaceholder")}
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        required
        autoComplete="email"
      />
      <div>
        <FormField
          name="password"
          type="password"
          label={t("password")}
          placeholder={t("passwordPlaceholder")}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          autoComplete="new-password"
          error={password.length > 0 && password.length < 8 ? t("passwordHint") : undefined}
        />
      </div>

      {error && (
        <div className="rounded-lg border border-[#ff6b6b]/30 bg-[#ff6b6b]/[0.06] px-3 py-2 text-sm text-[#ff6b6b]">
          {error}
        </div>
      )}

      <button
        type="submit"
        disabled={loading || password.length < 8}
        className="group flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--color-gold)] px-4 py-3 text-sm font-semibold text-[var(--color-ink)] transition-all hover:bg-[var(--color-gold-soft)] hover:shadow-[0_0_30px_-8px_rgba(242,198,97,0.6)] disabled:opacity-60 disabled:cursor-not-allowed"
      >
        {loading ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <>
            {t("signupBtn")}
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          </>
        )}
      </button>
      <p className="text-xs text-[var(--color-muted)] text-center">{t("agree")}</p>
    </form>
  );
}
