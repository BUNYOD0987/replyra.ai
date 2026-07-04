import { getTranslations, setRequestLocale } from "next-intl/server";
import PageHeader from "@/components/app/PageHeader";
import DemoBadge from "@/components/app/DemoBadge";
import StatCard from "@/components/app/StatCard";
import { TrendingUp } from "lucide-react";

const BARS = [38, 52, 41, 68, 55, 79, 64, 88, 72, 95, 82, 100];
const MAX = Math.max(...BARS);

const CHANNEL_DATA = [
  { name: "Telegram", value: 62 },
  { name: "WhatsApp", value: 28 },
  { name: "Website", value: 10 },
];

export default async function AnalyticsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("analyticsB");

  return (
    <div>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <DemoBadge />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <StatCard label={t("chats")} value="2 481" delta="18%" />
        <StatCard label={t("leads")} value="342" delta="24%" />
        <StatCard label={t("conversion")} value="13.8%" delta="2.1%" />
        <StatCard label={t("cost")} value="94k" delta="7%" up={false} />
      </div>

      <div className="grid lg:grid-cols-[1.5fr_1fr] gap-6">
        {/* Chart */}
        <div className="card-pro rounded-2xl p-6">
          <div className="flex items-center justify-between mb-5">
            <span className="text-xs text-[var(--color-muted)] uppercase tracking-wider">{t("chats")}</span>
            <span className="text-xs text-[#3ddc84] flex items-center gap-1">
              <TrendingUp className="h-3 w-3" /> +18.4%
            </span>
          </div>
          <div className="flex items-end justify-between gap-2 h-48">
            {BARS.map((h, i) => (
              <div
                key={`bar-${i}-${h}`}
                className="flex-1 rounded-t-sm bg-gradient-to-t from-[var(--color-lapis-deep)] to-[var(--color-lapis-glow)] hover:from-[var(--color-gold-deep)] hover:to-[var(--color-gold)] transition-colors"
                style={{ height: `${(h / MAX) * 100}%` }}
              />
            ))}
          </div>
        </div>

        {/* By channel */}
        <div className="card-pro rounded-2xl p-6">
          <span className="text-xs text-[var(--color-muted)] uppercase tracking-wider mb-5 block">
            {t("byChannel")}
          </span>
          <div className="space-y-4">
            {CHANNEL_DATA.map((c) => (
              <div key={c.name}>
                <div className="flex justify-between text-sm mb-1.5">
                  <span className="text-[var(--color-silk)]/80">{c.name}</span>
                  <span className="text-[var(--color-muted)]">{c.value}%</span>
                </div>
                <div className="h-2 rounded-full bg-white/5 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[var(--color-lapis)] to-[var(--color-gold)]"
                    style={{ width: `${c.value}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
