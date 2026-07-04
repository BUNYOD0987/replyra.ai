import { getTranslations, setRequestLocale } from "next-intl/server";
import PageHeader from "@/components/app/PageHeader";
import DemoBadge from "@/components/app/DemoBadge";
import { Plus } from "lucide-react";

const STAGES = ["new", "contacted", "qualified", "won", "lost"] as const;
const LEADS: Record<string, { name: string; source: string; value: string }[]> = {
  new: [
    { name: "Akmal Rahimov", source: "Telegram", value: "1 200 000" },
    { name: "Gulnoza Saidova", source: "Website", value: "450 000" },
  ],
  contacted: [{ name: "Bobur Aliyev", source: "WhatsApp", value: "890 000" }],
  qualified: [{ name: "Madina Yusupova", source: "Instagram", value: "2 100 000" }],
  won: [{ name: "Sardor Karimov", source: "Telegram", value: "3 500 000" }],
  lost: [],
};

export default async function CrmPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("crmB");

  return (
    <div>
      <PageHeader
        title={t("title")}
        subtitle={t("subtitle")}
        action={
          <button type="button" className="inline-flex items-center gap-2 rounded-full bg-[var(--color-gold)] px-5 py-2.5 text-sm font-semibold text-[var(--color-ink)] hover:bg-[var(--color-gold-soft)] transition-colors">
            <Plus className="h-4 w-4" />
            {t("newLead")}
          </button>
        }
      />
      <DemoBadge />

      {/* Kanban */}
      <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-4">
        {STAGES.map((stage) => {
          const leads = LEADS[stage] ?? [];
          return (
            <div key={stage} className="card-pro rounded-2xl p-4">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-semibold text-[var(--color-silk)]/80">{t(`stages.${stage}`)}</span>
                <span className="text-[10px] text-[var(--color-muted)] bg-white/5 rounded-full px-2 py-0.5">
                  {leads.length}
                </span>
              </div>
              <div className="space-y-2">
                {leads.map((l) => (
                  <div key={l.name} className="rounded-lg border border-[var(--color-line)] bg-white/[0.02] p-3 hover:border-[var(--color-gold)]/30 transition-colors cursor-pointer">
                    <div className="text-sm font-medium text-[var(--color-silk)]">{l.name}</div>
                    <div className="flex items-center justify-between mt-1.5">
                      <span className="text-[11px] text-[var(--color-muted)]">{l.source}</span>
                      <span className="text-[11px] text-[var(--color-gold)]">{l.value}</span>
                    </div>
                  </div>
                ))}
                {leads.length === 0 && (
                  <div className="text-center text-xs text-[var(--color-muted)]/50 py-4">—</div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
