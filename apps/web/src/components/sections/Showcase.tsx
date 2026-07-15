import { getTranslations } from "next-intl/server";
import Container from "@/components/ui/Container";
import Reveal from "@/components/ui/Reveal";
import SectionHeader from "@/components/ui/SectionHeader";
import { Check } from "lucide-react";

export default async function Showcase() {
  const t = await getTranslations("showcase");
  const rules = t.raw("rules") as string[];
  const fields = t.raw("fields") as Record<string, { label: string; value: string }>;
  const kb = t.raw("kb") as { label: string; value: string };

  return (
    <section className="py-24 md:py-32 border-t border-border">
      <Container>
        <div className="grid lg:grid-cols-2 gap-14 lg:gap-20 items-center">
          {/* Copy */}
          <div>
            <SectionHeader
              number="06"
              eyebrow={t("eyebrow")}
              title={t("title")}
              subtitle={t("subtitle")}
            />
          </div>

          {/* Config editor mock — light scheme */}
          <Reveal delay={0.1}>
            <div className="rounded-2xl overflow-hidden border border-border bg-card shadow-[var(--shadow-card)] font-[var(--font-mono)]">
              {/* Tab bar */}
              <div className="flex items-center gap-2 px-4 py-3 border-b border-border bg-secondary/60">
                <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" />
                <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" />
                <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]" />
                <span className="ml-3 text-xs text-muted-foreground">
                  {t("codeTitle")}
                </span>
              </div>
              {/* Body */}
              <div className="p-6 space-y-5 text-[13px] leading-relaxed">
                {/* fields */}
                {Object.entries(fields).map(([key, f]) => (
                  <div key={key} className="flex gap-4">
                    <span className="w-24 shrink-0 text-muted-foreground">
                      {f.label}
                    </span>
                    <span className="text-foreground">
                      <span className="text-[var(--color-lapis)]">"</span>
                      {f.value}
                      <span className="text-[var(--color-lapis)]">"</span>
                    </span>
                  </div>
                ))}

                {/* rules */}
                <div>
                  <div className="text-muted-foreground mb-2">{"//"}</div>
                  {rules.map((r, i) => (
                    <div key={`rule-${i}-${r}`} className="flex items-start gap-2.5 py-1 text-foreground/90">
                      <span className="mt-0.5 shrink-0 text-primary">→</span>
                      <span>{r}</span>
                    </div>
                  ))}
                </div>

                {/* KB chip */}
                <div className="flex items-center gap-2 pt-2 border-t border-border">
                  <span className="h-5 w-5 rounded-md bg-[var(--color-lapis)]/10 text-[var(--color-lapis)] grid place-items-center">
                    <Check className="h-3 w-3" strokeWidth={3} />
                  </span>
                  <span className="text-muted-foreground">{kb.label}:</span>
                  <span className="text-foreground/90">{kb.value}</span>
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </Container>
    </section>
  );
}
