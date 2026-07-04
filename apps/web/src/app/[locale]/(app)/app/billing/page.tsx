import { getTranslations, setRequestLocale } from "next-intl/server";
import PageHeader from "@/components/app/PageHeader";
import DemoBadge from "@/components/app/DemoBadge";
import { Check } from "lucide-react";

export default async function BillingPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("billingB");

  const usagePercent = 68;

  return (
    <div>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <DemoBadge />

      <div className="grid lg:grid-cols-3 gap-6 mb-8">
        {/* Current plan */}
        <div className="card-pro rounded-2xl p-6 lg:col-span-1">
          <span className="text-xs text-[var(--color-muted)] uppercase tracking-wider">{t("currentPlan")}</span>
          <div className="mt-2 font-[var(--font-display)] text-3xl font-bold text-gradient">{t("plans.free")}</div>

          <div className="mt-6">
            <div className="flex justify-between text-sm mb-2">
              <span className="text-[var(--color-silk)]/80">{t("messages")}</span>
              <span className="text-[var(--color-muted)]">342 {t("of")} 500</span>
            </div>
            <div className="h-2.5 rounded-full bg-white/5 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[var(--color-lapis)] to-[var(--color-gold)]"
                style={{ width: `${usagePercent}%` }}
              />
            </div>
          </div>

          <button type="button" className="mt-6 w-full rounded-lg bg-[var(--color-gold)] px-4 py-2.5 text-sm font-semibold text-[var(--color-ink)] hover:bg-[var(--color-gold-soft)] transition-colors">
            {t("upgrade")}
          </button>
        </div>

        {/* Payment methods */}
        <div className="card-pro rounded-2xl p-6 lg:col-span-2">
          <span className="text-xs text-[var(--color-muted)] uppercase tracking-wider">{t("payWith")}</span>
          <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
            {["Click", "Payme", "Uzcard", "Humo"].map((p) => (
              <div
                key={p}
                className="rounded-xl border border-[var(--color-line)] bg-white/[0.02] p-5 flex items-center justify-center font-[var(--font-display)] font-semibold text-[var(--color-silk)]/70 hover:border-[var(--color-gold)]/40 hover:text-[var(--color-silk)] transition-colors cursor-pointer"
              >
                {p}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Invoices */}
      <h3 className="font-[var(--font-display)] text-base font-semibold text-[var(--color-silk)] mb-4">{t("invoices")}</h3>
      <div className="card-pro rounded-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--color-line)] text-sm text-[var(--color-muted)]">
          <span>#INV-2024-001</span>
          <span>Start · 0 so'm</span>
          <span className="text-[#3ddc84] flex items-center gap-1"><Check className="h-3.5 w-3.5" /> Paid</span>
        </div>
      </div>
    </div>
  );
}
