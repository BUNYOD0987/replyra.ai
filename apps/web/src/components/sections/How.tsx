import { getTranslations } from "next-intl/server";
import Container from "@/components/ui/Container";
import Reveal from "@/components/ui/Reveal";
import { cn } from "@/lib/utils";

const STEPS = Array.from({ length: 9 }, (_, i) => i + 1);

export default async function How() {
  const t = await getTranslations("how");

  return (
    <section id="how" className="py-24 md:py-32">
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

        {/* Timeline */}
        <div className="relative">
          {/* Vertical line on mobile, horizontal-ish grid on desktop */}
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {STEPS.map((step, i) => (
              <Reveal key={step} delay={i * 0.06}>
                <div
                  className={cn(
                    "group relative h-full rounded-2xl border border-[var(--color-line)] p-6",
                    "bg-gradient-to-b from-white/[0.03] to-transparent",
                    "hover:border-primary/30 hover:shadow-lg hover:-translate-y-1 transition-all duration-300"
                  )}
                >
                  <div className="flex items-center justify-between mb-4">
                    <span className="font-[var(--font-mono)] text-xs text-[var(--color-gold)]/80">
                      {String(step).padStart(2, "0")}
                    </span>
                    <span className="h-8 w-px bg-gradient-to-b from-[var(--color-gold)]/40 to-transparent" />
                  </div>
                  <h3 className="font-[var(--font-display)] text-lg font-semibold text-[var(--color-silk)] mb-2">
                    {t(`steps.${step}.title`)}
                  </h3>
                  <p className="text-sm text-[var(--color-muted)] leading-relaxed">
                    {t(`steps.${step}.desc`)}
                  </p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </Container>
    </section>
  );
}
