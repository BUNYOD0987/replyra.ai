"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import Container from "@/components/ui/Container";
import { Plus, Minus } from "lucide-react";
import { cn } from "@/lib/utils";

const KEYS = ["1", "2", "3", "4", "5", "6"] as const;

export default function Faq() {
  const t = useTranslations("faq");
  const tRoot = useTranslations("faq.items");
  const [open, setOpen] = useState<string | null>("1");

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

        <div className="divide-y divide-[var(--color-line)] border-y border-[var(--color-line)]">
          {KEYS.map((key) => {
            const isOpen = open === key;
            return (
              <div key={key}>
                <button
                  type="button"
                  onClick={() => setOpen(isOpen ? null : key)}
                  className="flex w-full items-center justify-between gap-4 py-5 text-left group"
                  aria-expanded={isOpen}
                >
                  <span
                    className={cn(
                      "font-[var(--font-display)] text-lg font-medium transition-colors",
                      isOpen
                        ? "text-[var(--color-gold)]"
                        : "text-[var(--color-silk)] group-hover:text-[var(--color-gold)]"
                    )}
                  >
                    {tRoot(`${key}.q`)}
                  </span>
                  <span
                    className={cn(
                      "shrink-0 h-8 w-8 rounded-full grid place-items-center border transition-colors",
                      isOpen
                        ? "border-[var(--color-gold)] text-[var(--color-gold)] bg-[var(--color-gold)]/5"
                        : "border-[var(--color-line)] text-[var(--color-muted)]"
                    )}
                  >
                    {isOpen ? (
                      <Minus className="h-4 w-4" />
                    ) : (
                      <Plus className="h-4 w-4" />
                    )}
                  </span>
                </button>
                <div
                  className={cn(
                    "grid transition-all duration-300",
                    isOpen
                      ? "grid-rows-[1fr] opacity-100 pb-5"
                      : "grid-rows-[0fr] opacity-0"
                  )}
                >
                  <div className="overflow-hidden">
                    <p className="text-[var(--color-muted)] leading-relaxed pr-12">
                      {tRoot(`${key}.a`)}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </Container>
    </section>
  );
}
