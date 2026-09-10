"use client"

import SidebarQuota from "@/components/app/SidebarQuota"
import Logo from "@/components/layout/Logo"
import Wordmark from "@/components/layout/Wordmark"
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
} from "@/components/ui/sidebar"
import { Link, usePathname, useRouter } from "@/i18n/routing"
import { signOut } from "@/lib/auth-client"
import type { PlatformRole } from "@/lib/platform-role"
import {
  BarChart3,
  BookOpen,
  Bot,
  LayoutDashboard,
  LogOut,
  MessageSquareText,
  Phone,
  Plug,
  Settings,
  ShieldCheck,
  Users,
  Wallet,
  Workflow,
} from "lucide-react"
import { useTranslations } from "next-intl"
import { useState } from "react"

type NavItem = { href: string; icon: typeof LayoutDashboard; labelKey: string }
type NavGroup = { groupKey: string; items: NavItem[] }

const NAV: NavGroup[] = [
  {
    groupKey: "groupMain",
    items: [
      { href: "/app/dashboard", icon: LayoutDashboard, labelKey: "dashboard" },
      { href: "/app/agents", icon: Bot, labelKey: "agents" },
      // Was labelled "Prompt Studio" while pointing at the dialog list — the
      // actual prompt studio is the agent playground, reached from an agent.
      { href: "/app/conversations", icon: MessageSquareText, labelKey: "conversations" },
    ],
  },
  {
    groupKey: "groupProduct",
    items: [
      { href: "/app/knowledge", icon: BookOpen, labelKey: "knowledge" },
      { href: "/app/workflow", icon: Workflow, labelKey: "workflow" },
      // «Звонки» — за флагом, как IG/WA на странице интеграций. Голосовой
      // канал не подключён: нет номера телефона и нет способа включить его у
      // агента. Пункт в основной навигации вёл на страницу «канал не
      // подключён» — тупик на видном месте. Вернётся вместе с каналом:
      // NEXT_PUBLIC_VOICE_READY=true. Сама страница остаётся доступной по
      // прямой ссылке — историю звонков она показывает честно.
      ...(process.env.NEXT_PUBLIC_VOICE_READY === "true"
        ? [{ href: "/app/calls", icon: Phone, labelKey: "calls" }]
        : []),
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
]

export default function AppSidebar({
  userName,
  userEmail,
  role = null,
}: {
  userName: string
  userEmail: string
  role?: PlatformRole
}) {
  const t = useTranslations("sidebar")
  const tt = useTranslations("topbar")
  const ta = useTranslations("auth")
  const pathname = usePathname()
  const router = useRouter()
  const [loggingOut, setLoggingOut] = useState(false)
  const [logoutError, setLogoutError] = useState("")

  async function logout() {
    setLoggingOut(true)
    setLogoutError("")
    try {
      const { error } = await signOut()
      if (error) throw new Error(error.message ?? "signOut failed")
      // After logout land on the public landing, not the login form.
      router.push("/")
      router.refresh()
    } catch {
      // Session is still active — stay on the page and let the user retry.
      setLogoutError(ta("errors.generic"))
      setLoggingOut(false)
    }
  }

  return (
    <Sidebar
      collapsible="icon"
      variant="sidebar"
      srTitle={t("menuTitle")}
      srDescription={t("menuDescription")}
    >
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            {/* Collapsed, the button is forced to size-10/p-3 and clips its
                children, which left the mark squeezed next to a stray "R" from
                the wordmark. The wrapper keeps the mark out of reach of the
                button's [&>svg]:size-4 rule, p-0 gives it the full 32px, and
                the wordmark hides outright rather than truncating. */}
            <SidebarMenuButton size="lg" asChild className="group-data-[collapsible=icon]:!p-0">
              <Link href="/app/dashboard">
                <div className="hidden size-8 shrink-0 items-center justify-center group-data-[collapsible=icon]:flex">
                  <Logo className="h-6 w-auto text-brand" />
                </div>
                <Wordmark className="text-[19px] text-sidebar-foreground group-data-[collapsible=icon]:hidden" />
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
                const active = pathname.startsWith(item.href)
                const Icon = item.icon
                return (
                  <SidebarMenuItem key={item.href}>
                    <SidebarMenuButton asChild isActive={active} tooltip={t(item.labelKey)}>
                      <Link href={item.href}>
                        <Icon />
                        <span>{t(item.labelKey)}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                )
              })}
            </SidebarMenu>
          </SidebarGroup>
        ))}

        {/* Developer-консоль — только для ADMIN_EMAILS (сервер уже разрешил роль,
            API пере-проверяет каждый вызов). */}
        {role === "developer" && (
          <SidebarGroup>
            <SidebarGroupLabel>{t("groupAdmin")}</SidebarGroupLabel>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  asChild
                  isActive={pathname.startsWith("/app/developer")}
                  tooltip={t("admin")}
                >
                  <Link href="/app/developer">
                    <ShieldCheck />
                    <span>{t("admin")}</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroup>
        )}

        {/* Админ-консоль поддержки — для записей в platform_admins. */}
        {role === "admin" && (
          <SidebarGroup>
            <SidebarGroupLabel>{t("groupSupport")}</SidebarGroupLabel>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  asChild
                  isActive={pathname.startsWith("/app/admin")}
                  tooltip={t("supportConsole")}
                >
                  <Link href="/app/admin">
                    <ShieldCheck />
                    <span>{t("supportConsole")}</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroup>
        )}
      </SidebarContent>

      <SidebarFooter>
        {/* Остаток сообщений — то, из-за чего агент замолкает. Держим на виду,
            а не прячем на странице «Оплаты»: у Zowy на этом месте баланс, и
            это единственное, в чём их сайдбар объективно сильнее. */}
        <SidebarQuota />
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild>
              <Link href="/app/settings">
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand text-xs font-bold text-brand-foreground">
                  {userName.charAt(0).toUpperCase()}
                </span>
                <div className="grid flex-1 text-left leading-tight">
                  <span className="truncate text-sm font-medium">{userName}</span>
                  <span className="truncate text-xs text-sidebar-foreground/60">{userEmail}</span>
                </div>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton onClick={logout} disabled={loggingOut} tooltip={tt("logout")}>
              <LogOut />
              <span>{tt("logout")}</span>
            </SidebarMenuButton>
            {logoutError && (
              <div
                role="alert"
                className="mt-1 rounded-lg border border-destructive/30 bg-destructive/10 px-2 py-1.5 text-xs text-destructive group-data-[collapsible=icon]:hidden"
              >
                {logoutError}
              </div>
            )}
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  )
}
