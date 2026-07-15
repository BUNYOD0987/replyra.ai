"use client";

import Link from "next/link";
import { cn } from "@/lib/utils";

type Variant = "primary" | "ghost" | "outline";

const base =
  "inline-flex items-center justify-center gap-2 rounded-full font-medium transition-all duration-300 focus-visible:outline-none disabled:opacity-50 disabled:cursor-not-allowed";

const variants: Record<Variant, string> = {
  primary:
    "bg-primary text-primary-foreground hover:brightness-105 shadow-[var(--shadow-card)] px-6 py-3 text-sm",
  outline:
    "border border-border text-foreground hover:border-primary/50 hover:bg-secondary px-6 py-3 text-sm",
  ghost:
    "text-muted-foreground hover:text-foreground px-3 py-2 text-sm",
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
