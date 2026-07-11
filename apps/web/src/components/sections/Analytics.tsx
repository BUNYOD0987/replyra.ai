import { getTranslations } from "next-intl/server";
import Container from "@/components/ui/Container";
import Reveal from "@/components/ui/Reveal";
import { TrendingUp, TrendingDown } from "lucide-react";

export default async function Analytics() {
  const t = await getTranslations("analytics");

  // Mock chart data
  const bars = [38, 52, 41, 68, 55, 79, 64, 88, 72, 95, 82, 100];
  const maxBar = Math.max(...bars);

  return (
    <section className="py-24 md:py-32 border-t border-[var(--color-line)]">
      <Container>
        <div className="grid lg:grid-cols-[0.85fr_1.15fr] gap-12 lg:gap-16 items-center">
          {/* Dashboard mock */}
          <Reveal className="order-2 lg:order-1">
            <div className="relative rounded-3xl border border-[var(--color-line)] bg-[var(--color-ink-2)]/70 backdrop-blur-2xl p-6 overflow-hidden shadow-lg">
              <div className="absolute -inset-2 bg-gradient-to-tr from-[var(--color-lapis-deep)]/20 to-[var(--color-gold)]/10 blur-2xl rounded-[2rem] -z-10" />

              {/* Metric cards */}
              <div className="grid grid-cols-2 gap-3 mb-5">
                <Metric label={t("metrics.chats")} value="2 481" delta="+18%" up />
                <Metric label={t("metrics.leads")} value="342" delta="+24%" up />
                <Metric label={t("metrics.conv")} value="13.8%" delta="+2.1%" up />
                <Metric label={t("metrics.cost")} value="94k" delta="-7%" up={false} />
              </div>

              {/* Chart */}
              <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-ink)]/60 p-5">
                <div className="flex items-center justify-between mb-4">
                  <span className="text-xs text-[var(--color-muted)] uppercase tracking-wider">
                    12 {""}
                  </span>
                  <span className="text-xs text-[#3ddc84] flex items-center gap-1">
                    <TrendingUp className="h-3 w-3" /> +18.4%
                  </span>
                </div>
                <div className="flex items-end justify-between gap-1.5 h-32">
                  {bars.map((h, i) => (
                    <div
                      key={`b-${i}-${h}`}
                      className="flex-1 rounded-t-sm bg-gradient-to-t from-[var(--color-lapis-deep)] to-[var(--color-lapis-glow)] hover:from-[var(--color-gold-deep)] hover:to-[var(--color-gold)] transition-colors"
                      style={{ height: `${(h / maxBar) * 100}%` }}
                    />
                  ))}
                </div>
              </div>
            </div>
          </Reveal>

          {/* Copy */}
          <div className="order-1 lg:order-2">
            <div className="eyebrow mb-5 text-[var(--color-gold)]">
              <span className="inline-flex items-center gap-2">
                <span className="h-px w-6 bg-[var(--color-gold)]/60" />
                {t("eyebrow")}
              </span>
            </div>
            <h2 className="font-[var(--font-display)] text-4xl md:text-5xl font-bold tracking-tight leading-[1.05] [text-wrap:balance]">
              {t("title")}
            </h2>
            <p className="mt-5 text-lg text-[var(--color-muted)] max-w-lg leading-relaxed">
              {t("subtitle")}
            </p>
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
    <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-ink)]/60 p-4 transition-all duration-300 hover:border-primary/15">
      <div className="text-[11px] text-[var(--color-muted)] uppercase tracking-wider mb-1.5">
        {label}
      </div>
      <div className="font-[var(--font-display)] text-2xl font-bold text-[var(--color-silk)]">
        {value}
      </div>
      <div
        className={`mt-1 text-[11px] flex items-center gap-1 ${
          up ? "text-[#3ddc84]" : "text-[#ff6b6b]"
        }`}
      >
        {up ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
        {delta}
      </div>
    </div>
  );
}
