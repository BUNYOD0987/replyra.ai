"use client";

import { Check, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "@/i18n/routing";
import { api } from "@/lib/api";

type Plan = {
  id: string;
  name: { uz: string; ru: string; en: string };
  priceUZS: number;
  messageQuota: number;
  features: { uz: string[]; ru: string[]; en: string[] };
  popular?: boolean;
};
type Sub = {
  plan: string;
  status: string;
  messageQuota: number;
  usage: number;
};

const fmt = (n: number) => new Intl.NumberFormat("uz-UZ").format(n);

export default function BillingManager({ locale }: { locale: "uz" | "ru" | "en" }) {
  const tc = useTranslations("common");
  const router = useRouter();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [sub, setSub] = useState<Sub | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);

  const load = useCallback(async () => {
    try {
      const [p, s] = await Promise.all([
        api.billing.plans.get(),
        api.billing.subscription.get(),
      ]);
      const unauthorized = [p.error, s.error].some(
        (e) => e && (e.status === 401 || e.status === 403),
      );
      if (unauthorized) {
        router.push("/login");
        return;
      }
      if (p.error || s.error) {
        setLoadError(true);
        return;
      }
      setLoadError(false);
      if (p.data) setPlans(p.data.plans as Plan[]);
      if (s.data) setSub(s.data as Sub);
    } catch {
      // Network failure (Eden throws on fetch rejection)
      setLoadError(true);
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  async function pay(planId: string, provider: "payme" | "click") {
    setBusy(`${planId}:${provider}`);
    try {
      const { data, error } = await api.billing.checkout.post({ planId, provider });
      if (error || !data?.checkoutUrl) return;
      window.location.href = data.checkoutUrl; // redirect to provider checkout
    } finally {
      setBusy(null);
    }
  }

  const usagePct = sub && sub.messageQuota > 0
    ? Math.min(100, Math.round((sub.usage / sub.messageQuota) * 100))
    : 0;

  return (
    <div className="space-y-8">
      {loadError && (
        <div
          role="alert"
          className="flex items-center justify-between rounded-lg border border-[#ff6b6b]/30 bg-[#ff6b6b]/[0.06] px-3 py-2 text-sm text-[#ff6b6b]"
        >
          <span>{tc("loadError")}</span>
          <button
            type="button"
            onClick={() => void load()}
            className="font-medium underline underline-offset-2 hover:opacity-80"
          >
            {tc("retry")}
          </button>
        </div>
      )}
      {/* Current subscription */}
      {sub && (
        <div className="card-pro rounded-2xl p-6">
          <span className="text-xs text-[var(--color-muted)] uppercase tracking-wider">
            Joriy tarif
          </span>
          <div className="mt-2 font-[var(--font-display)] text-3xl font-bold text-gradient capitalize">
            {sub.plan}
          </div>
          <div className="mt-6 max-w-md">
            <div className="flex justify-between text-sm mb-2">
              <span className="text-[var(--color-silk)]/80">Xabarlar</span>
              <span className="text-[var(--color-muted)]">
                {fmt(sub.usage)} / {sub.messageQuota === 0 ? "∞" : fmt(sub.messageQuota)}
              </span>
            </div>
            <div className="h-2.5 rounded-full bg-white/5 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[var(--color-lapis)] to-[var(--color-gold)]"
                style={{ width: `${usagePct}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Plans */}
      <div className="grid md:grid-cols-3 gap-5">
        {plans.map((plan) => {
          const isCurrent = sub?.plan === plan.id;
          const paid = plan.priceUZS > 0;
          return (
            <div
              key={plan.id}
              className={`card-pro rounded-2xl p-6 flex flex-col ${
                plan.popular ? "border-[var(--color-gold)]/50" : ""
              }`}
            >
              <div className="font-[var(--font-display)] text-xl font-semibold text-[var(--color-silk)]">
                {plan.name[locale]}
              </div>
              <div className="mt-2 text-2xl font-bold text-[var(--color-silk)]">
                {plan.priceUZS === 0 ? "0" : fmt(plan.priceUZS)}
                <span className="text-sm text-[var(--color-muted)] font-normal"> so'm/oy</span>
              </div>
              <div className="text-xs text-[var(--color-muted)] mt-1">
                {plan.messageQuota === 0 ? "Cheksiz" : `${fmt(plan.messageQuota)} xabar/oy`}
              </div>

              <ul className="mt-4 space-y-2 flex-1">
                {plan.features[locale]?.map((f) => (
                  <li key={f} className="flex items-start gap-2 text-sm text-[var(--color-silk)]/80">
                    <Check className="h-4 w-4 text-[#3ddc84] mt-0.5 shrink-0" />
                    {f}
                  </li>
                ))}
              </ul>

              {isCurrent ? (
                <div className="mt-5 text-center text-sm text-[var(--color-muted)] py-2.5">
                  Joriy tarif
                </div>
              ) : paid ? (
                <div className="mt-5 grid grid-cols-2 gap-2">
                  {(["payme", "click"] as const).map((prov) => (
                    <button
                      key={prov}
                      type="button"
                      onClick={() => pay(plan.id, prov)}
                      disabled={busy !== null}
                      className="rounded-lg bg-[var(--color-gold)] px-3 py-2.5 text-sm font-semibold text-[var(--color-ink)] hover:bg-[var(--color-gold-soft)] disabled:opacity-40 flex items-center justify-center gap-1.5 capitalize"
                    >
                      {busy === `${plan.id}:${prov}` ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        prov
                      )}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="mt-5 text-center text-sm text-[var(--color-muted)] py-2.5">
                  Bepul
                </div>
              )}
            </div>
          );
        })}
      </div>

      <p className="text-xs text-[var(--color-muted)]">
        To'lov Payme yoki Click orqali. Test rejimi — real to'lov amalga oshmaydi.
      </p>
    </div>
  );
}
