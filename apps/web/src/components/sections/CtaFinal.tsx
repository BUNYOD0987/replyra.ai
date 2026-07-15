import { getTranslations } from "next-intl/server";
import Container from "@/components/ui/Container";
import Button from "@/components/ui/MarketingButton";
import { ArrowRight } from "lucide-react";

export default async function CtaFinal() {
  const t = await getTranslations("cta");

  return (
    <section className="py-24 md:py-32">
      <Container>
        {/* Inverted band: ink on light theme, paper on dark */}
        <div className="relative overflow-hidden rounded-[2rem] bg-foreground text-background px-8 py-20 md:px-20 md:py-28 text-center">
          <div
            className="absolute inset-0 opacity-[0.06]"
            style={{
              backgroundImage:
                "radial-gradient(circle, currentColor 1px, transparent 1px)",
              backgroundSize: "28px 28px",
            }}
          />
          <div className="relative">
            <h2 className="font-[var(--font-display)] text-4xl md:text-6xl font-bold tracking-tight leading-[1.05] [text-wrap:balance] mx-auto max-w-3xl">
              {t("title")}
            </h2>
            <p className="mt-6 text-lg opacity-70 max-w-xl mx-auto">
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
