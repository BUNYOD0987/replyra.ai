"use client";

import { useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter, usePathname } from "@/i18n/routing";
import { routing } from "@/i18n/routing";
import { Globe, Check } from "lucide-react";
import { useState, useRef, useEffect } from "react";
import { cn } from "@/lib/utils";

const LABELS: Record<string, string> = {
  uz: "O'zbekcha",
  ru: "Русский",
  en: "English",
};

export default function LocaleSwitcher() {
  const locale = useLocale();
  const t = useTranslations("meta");
  const router = useRouter();
  const pathname = usePathname();
  const [isPending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  function onSelect(next: string) {
    if (next === locale) {
      setOpen(false);
      return;
    }
    startTransition(() => {
      router.replace(pathname, { locale: next as typeof locale });
      setOpen(false);
    });
  }

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={t("langLabel")}
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={isPending}
        className="flex items-center gap-1.5 rounded-full border border-[var(--color-line)] px-3 py-2 text-xs text-[var(--color-silk)]/80 transition-colors hover:border-[var(--color-gold)]/60 hover:text-[var(--color-silk)]"
      >
        <Globe className="h-3.5 w-3.5" />
        <span className="uppercase">{locale}</span>
      </button>

      {open && (
        <div
          role="menu"
          aria-label={t("langLabel")}
          className="absolute right-0 mt-2 w-40 overflow-hidden rounded-2xl border border-[var(--color-line)] bg-[var(--color-ink-2)]/95 backdrop-blur-xl shadow-2xl z-50"
        >
          {routing.locales.map((l) => (
            <button
              type="button"
              key={l}
              role="menuitem"
              aria-current={l === locale ? "true" : undefined}
              onClick={() => onSelect(l)}
              className={cn(
                "flex w-full items-center justify-between px-4 py-2.5 text-sm transition-colors",
                l === locale
                  ? "text-[var(--color-gold)]"
                  : "text-[var(--color-silk)]/80 hover:bg-white/5 hover:text-[var(--color-silk)]"
              )}
            >
              {LABELS[l]}
              {l === locale && <Check className="h-3.5 w-3.5" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
