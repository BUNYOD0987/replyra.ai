"use client"

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion"
import { useTranslations } from "next-intl"
import FadeIn from "./FadeIn"

const KEYS = ["1", "2", "3", "4", "5", "6"] as const

export default function FaqSection() {
  const t = useTranslations("faq")
  const items = useTranslations("faq.items")
  return (
    <section id="faq" className="border-t border-[var(--lp-line)] py-28">
      <div className="mx-auto w-full max-w-[760px] px-5 md:px-10">
        <FadeIn className="mb-12">
          <h2 className="text-[clamp(2.1rem,3.4vw,3.1rem)] font-extrabold leading-[1.08] tracking-[-0.025em]">
            {t("title")}
          </h2>
        </FadeIn>
        <FadeIn>
          <Accordion type="single" defaultValue="1" className="border-y border-[var(--lp-line)]">
            {KEYS.map((k) => (
              <AccordionItem
                key={k}
                value={k}
                className="border-b border-[var(--lp-line)] last:border-0"
              >
                <AccordionTrigger className="py-5 text-left text-[1.05rem] font-bold hover:no-underline hover:opacity-70">
                  {items(`${k}.q`)}
                </AccordionTrigger>
                <AccordionContent className="pr-10 text-base leading-relaxed text-[var(--lp-muted)]">
                  {items(`${k}.a`)}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </FadeIn>
      </div>
    </section>
  )
}
