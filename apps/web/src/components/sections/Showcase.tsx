import { getTranslations } from "next-intl/server";
import Container from "@/components/ui/Container";
import Reveal from "@/components/ui/Reveal";
import { Check } from "lucide-react";

export default async function Showcase() {
  const t = await getTranslations("showcase");
  const rules = t.raw("rules") as string[];
  const fields = t.raw("fields") as Record<string, { label: string; value: string }>;
  const kb = t.raw("kb") as { label: string; value: string };

  return (
    <section className="py-24 md:py-32 border-t border-[var(--color-line)]">
      <Container>
        <div className="grid lg:grid-cols-2 gap-14 lg:gap-20 items-center">
          {/* Copy */}
          <div>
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

          {/* Code editor mock */}
          <Reveal delay={0.1}>
            <div className="relative">
              <div className="absolute -inset-3 bg-gradient-to-tr from-[var(--color-lapis-deep)]/20 to-[var(--color-gold)]/10 blur-2xl rounded-[2rem] -z-10" />
              <div className="hairline rounded-2xl overflow-hidden bg-[var(--color-ink-2)]/80 backdrop-blur-xl shadow-2xl font-[var(--font-mono)]">
                {/* Tab bar */}
                <div className="flex items-center gap-2 px-4 py-3 border-b border-[var(--color-line)] bg-white/[0.02]">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]/60" />
                  <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]/60" />
                  <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]/60" />
                  <span className="ml-3 text-xs text-[var(--color-silk)]/70">
                    {t("codeTitle")}
                  </span>
                </div>
                {/* Body */}
                <div className="p-6 space-y-5 text-[13px] leading-relaxed">
                  {/* fields */}
                  {Object.entries(fields).map(([key, f]) => (
                    <div key={key} className="flex gap-4">
                      <span className="w-24 shrink-0 text-[var(--color-muted)]">
                        {f.label}
                      </span>
                      <span className="text-[var(--color-silk)]">
                        <span className="text-[var(--color-lapis-glow)]">"</span>
                        {f.value}
                        <span className="text-[var(--color-lapis-glow)]">"</span>
                      </span>
                    </div>
                  ))}

                  {/* rules */}
                  <div>
                    <div className="text-[var(--color-muted)] mb-2">{"//"}</div>
                    {rules.map((r, i) => (
                      <div key={`rule-${i}-${r}`} className="flex items-start gap-2.5 py-1 text-[var(--color-silk)]/90">
                        <span className="mt-0.5 shrink-0 text-[var(--color-gold)]">→</span>
                        <span>{r}</span>
                      </div>
                    ))}
                  </div>

                  {/* KB chip */}
                  <div className="flex items-center gap-2 pt-2 border-t border-[var(--color-line)]">
                    <span className="h-5 w-5 rounded-md bg-[var(--color-lapis)]/15 text-[var(--color-lapis-glow)] grid place-items-center">
                      <Check className="h-3 w-3" strokeWidth={3} />
                    </span>
                    <span className="text-[var(--color-muted)]">{kb.label}:</span>
                    <span className="text-[var(--color-silk)]/90">{kb.value}</span>
                  </div>
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </Container>
    </section>
  );
}
