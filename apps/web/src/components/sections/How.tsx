import { getTranslations } from "next-intl/server";
import Container from "@/components/ui/Container";
import Reveal from "@/components/ui/Reveal";
import SectionHeader from "@/components/ui/SectionHeader";

const STEPS = Array.from({ length: 9 }, (_, i) => i + 1);

export default async function How() {
  const t = await getTranslations("how");

  return (
    <section id="how" className="py-24 md:py-32">
      <Container>
        <SectionHeader
          number="02"
          eyebrow={t("eyebrow")}
          title={t("title")}
          subtitle={t("subtitle")}
        />

        {/* Editorial timeline: flat cells, top rules, mono numbering */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-10 gap-y-12">
          {STEPS.map((step, i) => (
            <Reveal key={step} delay={i * 0.05}>
              <div className="group border-t border-border pt-5 h-full">
                <div className="flex items-baseline justify-between">
                  <span className="font-[var(--font-mono)] text-xs text-primary">
                    {String(step).padStart(2, "0")}
                  </span>
                  <span className="h-1.5 w-1.5 rounded-full bg-border group-hover:bg-primary transition-colors" />
                </div>
                <h3 className="mt-4 font-[var(--font-display)] text-lg font-semibold text-foreground">
                  {t(`steps.${step}.title`)}
                </h3>
                <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
                  {t(`steps.${step}.desc`)}
                </p>
              </div>
            </Reveal>
          ))}
        </div>
      </Container>
    </section>
  );
}
