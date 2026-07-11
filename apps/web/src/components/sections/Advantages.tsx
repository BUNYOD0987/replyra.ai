import { getTranslations } from "next-intl/server";
import Container from "@/components/ui/Container";
import Reveal from "@/components/ui/Reveal";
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
    <section id="features" className="py-24 md:py-32 border-t border-[var(--color-line)]">
      <Container>
        <div className="max-w-2xl mb-16">
          <div className="eyebrow mb-5 text-[var(--color-gold)]">
            <span className="inline-flex items-center gap-2">
              <span className="h-px w-6 bg-[var(--color-gold)]/60" />
              {t("eyebrow")}
            </span>
          </div>
          <h2 className="font-[var(--font-display)] text-4xl md:text-6xl font-bold tracking-tight leading-[1.05] [text-wrap:balance]">
            {t("title")}
          </h2>
        </div>

        <div className="grid sm:grid-cols-2 gap-px bg-[var(--color-line)] rounded-3xl overflow-hidden border border-[var(--color-line)]">
          {ITEMS.map(({ key, Icon }, i) => (
            <Reveal key={key} delay={i * 0.08}>
              <div className="group h-full bg-[var(--color-ink)] p-10 hover:bg-[var(--color-ink-2)] transition-all duration-300 hover:shadow-md">
                <div className="flex items-start gap-5">
                  <div className="shrink-0 h-14 w-14 rounded-2xl border border-[var(--color-gold)]/30 bg-[var(--color-gold)]/5 grid place-items-center text-[var(--color-gold)] transition-transform duration-300 group-hover:scale-110">
                    <Icon className="h-7 w-7" strokeWidth={1.5} />
                  </div>
                  <div>
                    <h3 className="font-[var(--font-display)] text-xl font-semibold text-[var(--color-silk)] mb-2">
                      {t(`items.${key}.title`)}
                    </h3>
                    <p className="text-base text-[var(--color-muted)] leading-relaxed">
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
