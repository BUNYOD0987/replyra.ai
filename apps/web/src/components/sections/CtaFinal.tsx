import { getTranslations } from "next-intl/server";
import Container from "@/components/ui/Container";
import Button from "@/components/ui/MarketingButton";
import { ArrowRight } from "lucide-react";

export default async function CtaFinal() {
  const t = await getTranslations("cta");

  return (
    <section className="py-24 md:py-32">
      <Container>
        <div className="relative overflow-hidden rounded-[2.5rem] border border-[var(--color-gold)]/20 bg-gradient-to-br from-[var(--color-ink-2)] via-[var(--color-ink-3)] to-[var(--color-ink-2)] px-8 py-20 md:px-20 md:py-28 text-center shadow-[0_0_40px_-10px_rgba(242,198,97,0.4)]">
          {/* Decorative glows */}
          <div className="absolute -top-24 -left-24 h-72 w-72 rounded-full bg-[var(--color-lapis)]/20 blur-3xl" />
          <div className="absolute -bottom-24 -right-24 h-72 w-72 rounded-full bg-[var(--color-gold)]/15 blur-3xl" />

          {/* Decorative ring */}
          <div className="absolute inset-0 flex items-center justify-center -z-0 opacity-15">
            <div className="h-[400px] w-[400px] rounded-full border border-[var(--color-gold)]" />
            <div className="absolute h-[300px] w-[300px] rounded-full border border-[var(--color-gold)]" />
            <div className="absolute h-[200px] w-[200px] rounded-full border border-[var(--color-gold)]" />
          </div>

          <div className="relative">
            <h2 className="font-[var(--font-display)] text-4xl md:text-6xl font-bold tracking-tight leading-[1.05] [text-wrap:balance] mx-auto max-w-3xl">
              <span className="text-gradient">{t("title")}</span>
            </h2>
            <p className="mt-6 text-lg text-[var(--color-muted)] max-w-xl mx-auto">
              {t("subtitle")}
            </p>
            <div className="mt-10">
              <Button variant="primary" href="/signup" className="px-8 py-4 text-base">
                {t("button")}
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>
      </Container>
    </section>
  );
}
