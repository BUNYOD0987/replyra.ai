"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/routing";
import Container from "@/components/ui/Container";
import Button from "@/components/ui/MarketingButton";
import LocaleSwitcher from "./LocaleSwitcher";
import ThemeToggle from "@/components/app/ThemeToggle";
import Logo from "./Logo";
import { Menu, X } from "lucide-react";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { key: "features", href: "/#features" },
  { key: "how", href: "/#how" },
  { key: "modules", href: "/#modules" },
  { key: "integrations", href: "/#integrations" },
  { key: "pricing", href: "/#pricing" },
] as const;

export default function Nav() {
  const t = useTranslations("nav");
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      className={cn(
        "fixed top-0 inset-x-0 z-50 transition-all duration-500 relative",
        scrolled
          ? "py-3 bg-[var(--color-ink)]/70 backdrop-blur-xl border-b border-[var(--color-line)] after:absolute after:inset-x-0 after:bottom-0 after:h-px after:bg-gradient-to-r after:from-transparent after:via-[var(--color-gold)]/20 after:to-transparent"
          : "py-5"
      )}
    >
      <Container className="flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2.5 group">
          <Logo className="h-8 w-8" />
          <span className="font-[var(--font-display)] text-xl font-bold tracking-tight text-[var(--color-silk)]">
            Replyra.AI
          </span>
        </Link>

        <nav className="hidden lg:flex items-center gap-1">
          {NAV_ITEMS.map((item) => (
            <Link
              key={item.key}
              href={item.href}
              className="px-4 py-2 text-sm text-[var(--color-silk)]/70 hover:text-[var(--color-silk)] transition-colors"
            >
              {t(item.key)}
            </Link>
          ))}
        </nav>

        <div className="hidden lg:flex items-center gap-3">
          <LocaleSwitcher />
          <ThemeToggle />
          <Button variant="ghost" href="/login">
            {t("login")}
          </Button>
          <Button variant="primary" href="/signup">
            {t("cta")}
          </Button>
        </div>

        <button
          type="button"
          className="lg:hidden p-2 text-[var(--color-silk)]"
          onClick={() => setMobileOpen((o) => !o)}
          aria-label="Menu"
        >
          {mobileOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
        </button>
      </Container>

      {/* Mobile */}
      {mobileOpen && (
        <div className="lg:hidden absolute top-full inset-x-0 bg-[var(--color-ink-2)]/98 backdrop-blur-xl border-b border-[var(--color-line)] py-6">
          <Container className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => (
              <Link
                key={item.key}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="py-3 text-base text-[var(--color-silk)]/80 border-b border-[var(--color-line)]"
              >
                {t(item.key)}
              </Link>
            ))}
            <div className="flex items-center justify-between mt-4">
              <div className="flex items-center gap-3">
                <LocaleSwitcher />
                <ThemeToggle />
              </div>
              <Button variant="primary" href="/signup" onClick={() => setMobileOpen(false)}>
                {t("cta")}
              </Button>
            </div>
          </Container>
        </div>
      )}
    </header>
  );
}
