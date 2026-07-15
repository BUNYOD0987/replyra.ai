import { getTranslations } from "next-intl/server";
import Container from "@/components/ui/Container";
import Reveal from "@/components/ui/Reveal";
import SectionHeader from "@/components/ui/SectionHeader";
import Counter from "@/components/ui/Counter";
import { TrendingUp, TrendingDown } from "lucide-react";

export default async function Analytics() {
  const t = await getTranslations("analytics");

  // Mock chart data
  const bars = [38, 52, 41, 68, 55, 79, 64, 88, 72, 95, 82, 100];
  const maxBar = Math.max(...bars);

  return (
    <section className="py-24 md:py-32 border-t border-border">
      <Container>
        <div className="grid lg:grid-cols-[0.85fr_1.15fr] gap-12 lg:gap-16 items-center">
          {/* Dashboard mock */}
          <Reveal className="order-2 lg:order-1">
            <div className="relative rounded-2xl border border-border bg-card p-6 overflow-hidden shadow-[var(--shadow-card)]">
              {/* Metric cards */}
              <div className="grid grid-cols-2 gap-3 mb-5">
                <Metric label={t("metrics.chats")} value="2 481" delta="+18%" up />
                <Metric label={t("metrics.leads")} value="342" delta="+24%" up />
                <Metric label={t("metrics.conv")} value="13.8%" delta="+2.1%" up />
                <Metric label={t("metrics.cost")} value="94k" delta="-7%" up={false} />
              </div>

              {/* Chart */}
              <div className="rounded-xl border border-border bg-secondary/40 p-5">
                <div className="flex items-center justify-between mb-4">
                  <span className="text-xs text-muted-foreground uppercase tracking-wider font-[var(--font-mono)]">
                    12
                  </span>
                  <span className="text-xs text-success flex items-center gap-1">
                    <TrendingUp className="h-3 w-3" /> +18.4%
                  </span>
                </div>
                <div className="flex items-end justify-between gap-1.5 h-32">
                  {bars.map((h, i) => (
                    <div
                      key={`b-${i}-${h}`}
                      className="flex-1 rounded-t-sm bg-gradient-to-t from-[var(--color-lapis-deep)] to-[var(--color-lapis-glow)]"
                      style={{ height: `${(h / maxBar) * 100}%` }}
                    />
                  ))}
                </div>
              </div>
            </div>
          </Reveal>

          {/* Copy */}
          <div className="order-1 lg:order-2">
            <SectionHeader
              number="08"
              eyebrow={t("eyebrow")}
              title={t("title")}
              subtitle={t("subtitle")}
            />
          </div>
        </div>
      </Container>
    </section>
  );
}

function Metric({
  label,
  value,
  delta,
  up,
}: {
  label: string;
  value: string;
  delta: string;
  up: boolean;
}) {
  return (
    <div className="rounded-xl border border-border bg-secondary/40 p-4">
      <div className="text-[11px] text-muted-foreground uppercase tracking-wider font-[var(--font-mono)] mb-1.5">
        {label}
      </div>
      <div className="font-[var(--font-display)] text-2xl font-bold text-foreground">
        <Counter value={value} />
      </div>
      <div
        className={`mt-1 text-[11px] flex items-center gap-1 ${
          up ? "text-success" : "text-destructive"
        }`}
      >
        {up ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
        {delta}
      </div>
    </div>
  );
}
