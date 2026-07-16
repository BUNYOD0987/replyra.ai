"use client";

import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { useTranslations } from "next-intl";
import { Monitor, Sun, Moon } from "lucide-react";

const MODES = [
  { value: "system", icon: Monitor, key: "themeSystem" },
  { value: "light", icon: Sun, key: "themeLight" },
  { value: "dark", icon: Moon, key: "themeDark" },
] as const;

export default function ThemeSwitch() {
  const t = useTranslations("footer");
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  return (
    <div
      role="radiogroup"
      aria-label={t("themeLabel")}
      className="inline-flex items-center rounded-full border border-[var(--lp-line)] p-0.5"
    >
      {MODES.map(({ value, icon: Icon, key }) => {
        const active = mounted && theme === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={t(key)}
            onClick={() => setTheme(value)}
            className={
              "flex h-8 w-8 items-center justify-center rounded-full transition-colors duration-300 ease-[var(--lp-ease)] " +
              (active
                ? "bg-[var(--lp-ink)]/8 text-[var(--lp-ink)] shadow-[inset_0_0_0_1px_var(--lp-line)]"
                : "text-[var(--lp-muted)] hover:text-[var(--lp-ink)]")
            }
          >
            <Icon className="h-4 w-4" strokeWidth={1.8} aria-hidden />
          </button>
        );
      })}
    </div>
  );
}
