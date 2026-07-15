import { getTranslations } from "next-intl/server";
import Container from "@/components/ui/Container";
import Reveal from "@/components/ui/Reveal";
import SectionHeader from "@/components/ui/SectionHeader";
import { Zap, CreditCard, ShieldCheck, Languages } from "lucide-react";

const ITEMS = [
  { key: "speed", Icon: Zap },
  { key: "payment", Icon: CreditCard },
  { key: "law", Icon: ShieldCheck },
  { key: "language", Icon: Languages },
] as const;

export default async function Advantages() {
  const t = await getTranslations("advantages");

  return (
    <section id="features" className="py-24 md:py-32 border-t border-border">
      <Container>
        <SectionHeader number="07" eyebrow={t("eyebrow")} title={t("title")} />

        <div className="grid sm:grid-cols-2 gap-px bg-border rounded-2xl overflow-hidden border border-border">
          {ITEMS.map(({ key, Icon }, i) => (
            <Reveal key={key} delay={i * 0.08}>
              <div className="group h-full bg-background p-10 hover:bg-secondary/50 transition-colors duration-300">
                <div className="flex items-start gap-5">
                  <div className="shrink-0 h-14 w-14 rounded-2xl bg-secondary grid place-items-center text-primary">
                    <Icon className="h-7 w-7" strokeWidth={1.5} />
                  </div>
                  <div>
                    <h3 className="font-[var(--font-display)] text-xl font-semibold text-foreground mb-2">
                      {t(`items.${key}.title`)}
                    </h3>
                    <p className="text-base text-muted-foreground leading-relaxed">
                      {t(`items.${key}.desc`)}
                    </p>
                  </div>
                </div>
              </div>
            </Reveal>
          ))}
        </div>
      </Container>
    </section>
  );
}
