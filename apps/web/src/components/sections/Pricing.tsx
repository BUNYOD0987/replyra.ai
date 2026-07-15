import { getTranslations } from "next-intl/server";
import Container from "@/components/ui/Container";
import Reveal from "@/components/ui/Reveal";
import SectionHeader from "@/components/ui/SectionHeader";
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
    <section id="pricing" className="py-24 md:py-32 border-t border-border">
      <Container>
        <SectionHeader
          number="09"
          eyebrow={t("eyebrow")}
          title={t("title")}
          subtitle={t("subtitle")}
          align="center"
        />

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6 items-stretch">
          {PLANS.map(({ key, popular }, i) => {
            const features = t.raw(`plans.${key}.features`) as string[];
            return (
              <Reveal key={key} delay={i * 0.1} className="h-full">
                <div
                  className={cn(
                    "relative h-full flex flex-col rounded-2xl p-8 bg-card border shadow-[var(--shadow-card)] transition-transform duration-300 hover:-translate-y-1",
                    popular ? "border-primary" : "border-border"
                  )}
                >
                  {popular && (
                    <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-primary px-4 py-1 text-[11px] font-semibold uppercase tracking-wider text-primary-foreground">
                      {t("popular")}
                    </span>
                  )}

                  <h3 className="font-[var(--font-display)] text-xl font-semibold text-foreground">
                    {t(`plans.${key}.name`)}
                  </h3>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {t(`plans.${key}.desc`)}
                  </p>

                  <div className="mt-6 mb-6">
                    <span className="font-[var(--font-display)] text-4xl font-bold text-foreground">
                      {t(`plans.${key}.price`)}
                    </span>
                    {key !== "ent" && (
                      <span className="ml-2 text-sm text-muted-foreground">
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
                        <span className="mt-0.5 shrink-0 h-4 w-4 rounded-full grid place-items-center bg-primary/10 text-primary">
                          <Check className="h-2.5 w-2.5" strokeWidth={3} />
                        </span>
                        <span className="text-foreground/85">{f}</span>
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
            <div className="eyebrow mb-5 text-muted-foreground flex justify-center">
              <span className="inline-flex items-center gap-2">
                <span className="h-px w-6 bg-[var(--color-lapis)]/60" />
                {t("voice.eyebrow")}
                <span className="ml-2 rounded-full bg-[var(--color-lapis)]/10 px-3 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--color-lapis)]">
                  {t("voice.comingSoon")}
                </span>
              </span>
            </div>
            <h2 className="font-[var(--font-display)] text-4xl md:text-5xl font-bold tracking-tight leading-[1.05] [text-wrap:balance] mx-auto max-w-3xl">
              {t("voice.title")}
            </h2>
            <p className="mt-5 text-lg text-muted-foreground max-w-2xl mx-auto">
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
                      "relative h-full flex flex-col rounded-2xl p-8 bg-card border shadow-[var(--shadow-card)] transition-transform duration-300 hover:-translate-y-1",
                      popular ? "border-[var(--color-lapis)]" : "border-border"
                    )}
                  >
                    {popular && (
                      <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-[var(--color-lapis)] px-4 py-1 text-[11px] font-semibold uppercase tracking-wider text-white">
                        {t("voice.popular")}
                      </span>
                    )}

                    <h3 className="font-[var(--font-display)] text-xl font-semibold text-foreground">
                      {t(`voice.plans.${key}.name`)}
                    </h3>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {t(`voice.plans.${key}.desc`)}
                    </p>

                    <div className="mt-6 mb-2">
                      <span className="font-[var(--font-display)] text-4xl font-bold text-foreground">
                        {t(`voice.plans.${key}.price`)}
                      </span>
                      {key !== "custom" && (
                        <span className="ml-2 text-sm text-muted-foreground">
                          / {t("voice.unit")}
                        </span>
                      )}
                    </div>
                    {key !== "custom" && (
                      <p className="text-xs text-muted-foreground mb-6">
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
                          <span className="mt-0.5 shrink-0 h-4 w-4 rounded-full grid place-items-center bg-[var(--color-lapis)]/10 text-[var(--color-lapis)]">
                            <Check className="h-2.5 w-2.5" strokeWidth={3} />
                          </span>
                          <span className="text-foreground/85">{f}</span>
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
