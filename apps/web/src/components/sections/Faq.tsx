"use client";

import { useTranslations } from "next-intl";
import Container from "@/components/ui/Container";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";

const KEYS = ["1", "2", "3", "4", "5", "6"] as const;

export default function Faq() {
  const t = useTranslations("faq");
  const tRoot = useTranslations("faq.items");

  return (
    <section className="py-24 md:py-32 border-t border-[var(--color-line)]">
      <Container className="max-w-3xl">
        <div className="text-center mb-14">
          <div className="eyebrow mb-5 text-[var(--color-gold)] flex justify-center">
            <span className="inline-flex items-center gap-2">
              <span className="h-px w-6 bg-[var(--color-gold)]/60" />
              {t("eyebrow")}
            </span>
          </div>
          <h2 className="font-[var(--font-display)] text-4xl md:text-5xl font-bold tracking-tight leading-[1.05]">
            {t("title")}
          </h2>
        </div>

        <Accordion type="single" defaultValue="1" className="border-y border-[var(--color-line)]">
          {KEYS.map((key) => (
            <AccordionItem key={key} value={key} className="border-b border-[var(--color-line)] last:border-0">
              <AccordionTrigger className="font-[var(--font-display)] text-lg font-medium text-left py-5 hover:text-[var(--color-gold)] transition-colors duration-300 hover:no-underline [&[data-state=open]]:text-[var(--color-gold)]">
                {tRoot(`${key}.q`)}
              </AccordionTrigger>
              <AccordionContent className="text-[var(--color-muted)] leading-relaxed pr-12 text-base">
                {tRoot(`${key}.a`)}
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </Container>
    </section>
  );
}
