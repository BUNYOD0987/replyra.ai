"use client";

import { useTranslations } from "next-intl";
import Container from "@/components/ui/Container";
import SectionHeader from "@/components/ui/SectionHeader";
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
    <section className="py-24 md:py-32 border-t border-border">
      <Container className="max-w-3xl">
        <SectionHeader
          number="10"
          eyebrow={t("eyebrow")}
          title={t("title")}
          align="center"
        />

        <Accordion type="single" defaultValue="1" className="border-y border-border">
          {KEYS.map((key) => (
            <AccordionItem key={key} value={key} className="border-b border-border last:border-0">
              <AccordionTrigger className="font-[var(--font-display)] text-lg font-medium text-left py-5 hover:text-primary transition-colors duration-300 hover:no-underline [&[data-state=open]]:text-primary">
                {tRoot(`${key}.q`)}
              </AccordionTrigger>
              <AccordionContent className="text-muted-foreground leading-relaxed pr-12 text-base">
                {tRoot(`${key}.a`)}
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </Container>
    </section>
  );
}
