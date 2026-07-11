"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Link, usePathname, useRouter } from "@/i18n/routing";
import Logo from "@/components/layout/Logo";
import { signOut } from "@/lib/auth-client";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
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
  LogOut,
} from "lucide-react";

type NavItem = { href: string; icon: typeof LayoutDashboard; labelKey: string };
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

export default function AppSidebar({
  userName,
  userEmail,
}: {
  userName: string;
  userEmail: string;
}) {
  const t = useTranslations("sidebar");
  const tt = useTranslations("topbar");
  const ta = useTranslations("auth");
  const pathname = usePathname();
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");

  async function logout() {
    setLoggingOut(true);
    setLogoutError("");
    try {
      const { error } = await signOut();
      if (error) throw new Error(error.message ?? "signOut failed");
      router.push("/login");
      router.refresh();
    } catch {
      // Session is still active — stay on the page and let the user retry.
      setLogoutError(ta("errors.generic"));
      setLoggingOut(false);
    }
  }

  return (
    <Sidebar collapsible="icon" variant="inset">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild>
              <Link href="/app/dashboard">
                <Logo className="size-7 shrink-0" />
                <span className="font-[var(--font-display)] text-lg font-bold text-sidebar-foreground">
                  Linza
                </span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        {NAV.map((group) => (
          <SidebarGroup key={group.groupKey}>
            <SidebarGroupLabel>{t(group.groupKey)}</SidebarGroupLabel>
            <SidebarMenu>
              {group.items.map((item) => {
                const active = pathname.startsWith(item.href);
                const Icon = item.icon;
                return (
                  <SidebarMenuItem key={item.href}>
                    <SidebarMenuButton
                      asChild
                      isActive={active}
                      tooltip={t(item.labelKey)}
                    >
                      <Link href={item.href}>
                        <Icon />
                        <span>{t(item.labelKey)}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild className="transition-all duration-300 hover:bg-white/[0.03]">
              <Link href="/app/settings">
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[var(--color-lapis)] to-[var(--color-lapis-deep)] text-xs font-semibold text-[var(--color-gold-soft)] shadow-[0_0_12px_-2px_rgba(75,163,255,0.4)]">
                  {userName.charAt(0).toUpperCase()}
                </span>
                <div className="grid flex-1 text-left leading-tight">
                  <span className="truncate text-sm font-medium">{userName}</span>
                  <span className="truncate text-xs text-sidebar-foreground/60">
                    {userEmail}
                  </span>
                </div>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton
              onClick={logout}
              disabled={loggingOut}
              tooltip={tt("logout")}
            >
              <LogOut />
              <span>{tt("logout")}</span>
            </SidebarMenuButton>
            {logoutError && (
              <div
                role="alert"
                className="mt-1 rounded-lg border border-[#ff6b6b]/30 bg-[#ff6b6b]/[0.06] px-2 py-1.5 text-xs text-[#ff6b6b] group-data-[collapsible=icon]:hidden"
              >
                {logoutError}
              </div>
            )}
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
