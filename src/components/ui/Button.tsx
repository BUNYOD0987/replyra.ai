"use client";

import Link from "next/link";
import { cn } from "@/lib/utils";

type Variant = "primary" | "ghost" | "outline";

const base =
  "inline-flex items-center justify-center gap-2 rounded-full font-medium transition-all duration-300 focus-visible:outline-none disabled:opacity-50 disabled:cursor-not-allowed";

const variants: Record<Variant, string> = {
  primary:
    "bg-[var(--color-gold)] text-[var(--color-ink)] hover:bg-[var(--color-gold-soft)] hover:shadow-[0_0_40px_-8px_rgba(242,198,97,0.6)] px-6 py-3 text-sm",
  outline:
    "border border-[var(--color-line)] text-[var(--color-silk)] hover:border-[var(--color-gold)] hover:bg-white/5 px-6 py-3 text-sm",
  ghost:
    "text-[var(--color-silk)]/80 hover:text-[var(--color-silk)] px-3 py-2 text-sm",
};

export default function Button({
  children,
  variant = "primary",
  href,
  className,
  onClick,
  type,
}: {
  children: React.ReactNode;
  variant?: Variant;
  href?: string;
  className?: string;
  onClick?: () => void;
  type?: "button" | "submit";
}) {
  const cls = cn(base, variants[variant], className);

  if (href) {
    return (
      <Link href={href} className={cls}>
        {children}
      </Link>
    );
  }

  return (
    <button type={type ?? "button"} onClick={onClick} className={cls}>
      {children}
    </button>
  );
}
