import { getTranslations } from "next-intl/server";
import Container from "@/components/ui/Container";
import Reveal from "@/components/ui/Reveal";
import Button from "@/components/ui/MarketingButton";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

const PLANS = [
  { key: "free", popular: false },
  { key: "pro", popular: false },
  { key: "business", popular: true },
  { key: "ent", popular: false },
] as const;

const VOICE_PLANS = [
  { key: "starter", popular: false },
  { key: "business", popular: true },
  { key: "custom", popular: false },
] as const;

export default async function Pricing() {
  const t = await getTranslations("pricing");

  return (
    <section id="pricing" className="py-24 md:py-32 border-t border-[var(--color-line)]">
      <Container>
        <div className="text-center mb-16">
          <div className="eyebrow mb-5 text-[var(--color-gold)] flex justify-center">
            <span className="inline-flex items-center gap-2">
              <span className="h-px w-6 bg-[var(--color-gold)]/60" />
              {t("eyebrow")}
            </span>
          </div>
          <h2 className="font-[var(--font-display)] text-4xl md:text-6xl font-bold tracking-tight leading-[1.05] [text-wrap:balance] mx-auto max-w-3xl">
            {t("title")}
          </h2>
          <p className="mt-5 text-lg text-[var(--color-muted)] max-w-2xl mx-auto">
            {t("subtitle")}
          </p>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6 items-stretch">
          {PLANS.map(({ key, popular }, i) => {
            const features = t.raw(`plans.${key}.features`) as string[];
            return (
              <Reveal key={key} delay={i * 0.1} className="h-full">
                <div
                  className={cn(
                    "relative h-full flex flex-col rounded-3xl p-8 transition-all duration-400",
                    popular
                      ? "border border-[var(--color-gold)]/50 bg-gradient-to-b from-[var(--color-gold)]/[0.06] to-transparent glow transition-all duration-300 hover:-translate-y-1"
                      : "border border-[var(--color-line)] bg-white/[0.02] hover:border-[var(--color-line)] hover:bg-white/[0.03] transition-all duration-300 hover:-translate-y-1 hover:shadow-lg"
                  )}
                >
                  {popular && (
                    <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-[var(--color-gold)] px-4 py-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--color-ink)]">
                      {t("popular")}
                    </span>
                  )}

                  <h3 className="font-[var(--font-display)] text-xl font-semibold text-[var(--color-silk)]">
                    {t(`plans.${key}.name`)}
                  </h3>
                  <p className="mt-1 text-sm text-[var(--color-muted)]">
                    {t(`plans.${key}.desc`)}
                  </p>

                  <div className="mt-6 mb-6">
                    <span className="font-[var(--font-display)] text-4xl font-bold text-[var(--color-silk)]">
                      {t(`plans.${key}.price`)}
                    </span>
                    {key !== "ent" && (
                      <span className="ml-2 text-sm text-[var(--color-muted)]">
                        / {t("month")}
                      </span>
                    )}
                  </div>

                  <Button
                    variant={popular ? "primary" : "outline"}
                    href="/signup"
                    className="w-full"
                  >
                    {t("cta")}
                  </Button>

                  <ul className="mt-7 space-y-3 flex-1">
                    {features.map((f, idx) => (
                      <li key={`feat-${idx}-${f}`} className="flex items-start gap-2.5 text-sm">
                        <span
                          className={cn(
                            "mt-0.5 shrink-0 h-4 w-4 rounded-full grid place-items-center",
                            popular
                              ? "bg-[var(--color-gold)]/20 text-[var(--color-gold)]"
                              : "bg-[var(--color-lapis)]/20 text-[var(--color-lapis-glow)]"
                          )}
                        >
                          <Check className="h-2.5 w-2.5" strokeWidth={3} />
                        </span>
                        <span className="text-[var(--color-silk)]/85">{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </Reveal>
            );
          })}
        </div>

        {/* Voice AI section */}
        <div className="mt-24 md:mt-32">
          <div className="text-center mb-16">
            <div className="eyebrow mb-5 text-[var(--color-lapis-glow)] flex justify-center">
              <span className="inline-flex items-center gap-2">
                <span className="h-px w-6 bg-[var(--color-lapis-glow)]/60" />
                {t("voice.eyebrow")}
                <span className="ml-2 rounded-full bg-[var(--color-lapis)]/15 px-3 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--color-lapis-glow)]">
                  {t("voice.comingSoon")}
                </span>
              </span>
            </div>
            <h2 className="font-[var(--font-display)] text-4xl md:text-5xl font-bold tracking-tight leading-[1.05] [text-wrap:balance] mx-auto max-w-3xl">
              {t("voice.title")}
            </h2>
            <p className="mt-5 text-lg text-[var(--color-muted)] max-w-2xl mx-auto">
              {t("voice.subtitle")}
            </p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6 items-stretch">
            {VOICE_PLANS.map(({ key, popular }, i) => {
              const features = t.raw(`voice.plans.${key}.features`) as string[];
              return (
                <Reveal key={key} delay={i * 0.1} className="h-full">
                  <div
                    className={cn(
                      "relative h-full flex flex-col rounded-3xl p-8 transition-all duration-400",
                      popular
                        ? "border border-[var(--color-lapis)]/60 bg-gradient-to-b from-[var(--color-lapis)]/[0.08] to-transparent glow transition-all duration-300 hover:-translate-y-1"
                        : "border border-[var(--color-line)] bg-white/[0.02] hover:border-[var(--color-line)] hover:bg-white/[0.03] transition-all duration-300 hover:-translate-y-1 hover:shadow-lg"
                    )}
                  >
                    {popular && (
                      <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-[var(--color-lapis)] px-4 py-1 text-[11px] font-semibold uppercase tracking-wider text-white">
                        {t("voice.popular")}
                      </span>
                    )}

                    <h3 className="font-[var(--font-display)] text-xl font-semibold text-[var(--color-silk)]">
                      {t(`voice.plans.${key}.name`)}
                    </h3>
                    <p className="mt-1 text-sm text-[var(--color-muted)]">
                      {t(`voice.plans.${key}.desc`)}
                    </p>

                    <div className="mt-6 mb-2">
                      <span className="font-[var(--font-display)] text-4xl font-bold text-[var(--color-silk)]">
                        {t(`voice.plans.${key}.price`)}
                      </span>
                      {key !== "custom" && (
                        <span className="ml-2 text-sm text-[var(--color-muted)]">
                          / {t("voice.unit")}
                        </span>
                      )}
                    </div>
                    {key !== "custom" && (
                      <p className="text-xs text-[var(--color-muted)] mb-6">
                        {t("voice.minMinutes")}
                      </p>
                    )}

                    <Button
                      variant={popular ? "primary" : "outline"}
                      className="w-full mt-auto opacity-50 cursor-not-allowed"
                    >
                      {t("voice.comingSoon")}
                    </Button>

                    <ul className="mt-7 space-y-3 flex-1">
                      {features.map((f, idx) => (
                        <li key={`vfeat-${idx}-${f}`} className="flex items-start gap-2.5 text-sm">
                          <span className="mt-0.5 shrink-0 h-4 w-4 rounded-full grid place-items-center bg-[var(--color-lapis)]/20 text-[var(--color-lapis-glow)]">
                            <Check className="h-2.5 w-2.5" strokeWidth={3} />
                          </span>
                          <span className="text-[var(--color-silk)]/85">{f}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </Reveal>
              );
            })}
          </div>
        </div>
      </Container>
    </section>
  );
}
