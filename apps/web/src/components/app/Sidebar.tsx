"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/routing";
import Logo from "@/components/layout/Logo";
import { cn } from "@/lib/utils";
import {
  LayoutDashboard,
  Bot,
  MessageSquareText,
  BookOpen,
  Workflow,
  Users,
  Plug,
  BarChart3,
  Wallet,
  Settings,
  X,
} from "lucide-react";

type NavItem = {
  href: string;
  icon: typeof LayoutDashboard;
  labelKey: string;
};

type NavGroup = { groupKey: string; items: NavItem[] };

const NAV: NavGroup[] = [
  {
    groupKey: "groupMain",
    items: [
      { href: "/app/dashboard", icon: LayoutDashboard, labelKey: "dashboard" },
      { href: "/app/agents", icon: Bot, labelKey: "agents" },
      { href: "/app/conversations", icon: MessageSquareText, labelKey: "promptStudio" },
    ],
  },
  {
    groupKey: "groupProduct",
    items: [
      { href: "/app/knowledge", icon: BookOpen, labelKey: "knowledge" },
      { href: "/app/workflow", icon: Workflow, labelKey: "workflow" },
      { href: "/app/crm", icon: Users, labelKey: "crm" },
      { href: "/app/integrations", icon: Plug, labelKey: "integrations" },
      { href: "/app/analytics", icon: BarChart3, labelKey: "analytics" },
    ],
  },
  {
    groupKey: "groupAccount",
    items: [
      { href: "/app/billing", icon: Wallet, labelKey: "billing" },
      { href: "/app/settings", icon: Settings, labelKey: "settings" },
    ],
  },
];

export default function Sidebar({
  mobileOpen,
  onClose,
}: {
  mobileOpen: boolean;
  onClose: () => void;
}) {
  const t = useTranslations("sidebar");
  const pathname = usePathname();

  return (
    <>
      {/* Mobile overlay */}
      {mobileOpen && (
        <div
          role="button"
          tabIndex={0}
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden"
          onClick={onClose}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === "Escape") onClose();
          }}
        />
      )}

      <aside
        className={cn(
          "fixed top-0 left-0 z-50 h-screen w-64 shrink-0 border-r border-[var(--color-line)] bg-[var(--color-ink-2)]/95 backdrop-blur-xl transition-transform duration-300 lg:translate-x-0",
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        )}
      >
        {/* Logo */}
        <div className="flex items-center justify-between px-5 h-16 border-b border-[var(--color-line)]">
          <Link href="/app/dashboard" className="flex items-center gap-2.5">
            <Logo className="h-7 w-7" />
            <span className="font-[var(--font-display)] text-lg font-bold text-[var(--color-silk)]">
              Linza
            </span>
          </Link>
          <button type="button"
            onClick={onClose}
            className="lg:hidden text-[var(--color-muted)] hover:text-[var(--color-silk)]"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Nav */}
        <nav className="px-3 py-5 space-y-6 overflow-y-auto h-[calc(100vh-4rem)]">
          {NAV.map((group) => (
            <div key={group.groupKey}>
              <p className="px-3 mb-2 text-[10px] font-[var(--font-mono)] uppercase tracking-[0.2em] text-[var(--color-muted)]/70">
                {t(group.groupKey)}
              </p>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const active = pathname.startsWith(item.href);
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={onClose}
                      className={cn(
                        "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
                        active
                          ? "bg-[var(--color-gold)]/10 text-[var(--color-gold)]"
                          : "text-[var(--color-silk)]/70 hover:bg-white/[0.04] hover:text-[var(--color-silk)]"
                      )}
                    >
                      <Icon
                        className="h-4 w-4 shrink-0"
                        strokeWidth={active ? 2 : 1.5}
                      />
                      {t(item.labelKey)}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
      </aside>
    </>
  );
}
