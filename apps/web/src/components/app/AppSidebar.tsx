"use client"

import SidebarQuota from "@/components/app/SidebarQuota"
import Logo from "@/components/layout/Logo"
import Wordmark from "@/components/layout/Wordmark"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarSeparator,
} from "@/components/ui/sidebar"
import { Link, usePathname, useRouter } from "@/i18n/routing"
import { api } from "@/lib/api"
import { signOut } from "@/lib/auth-client"
import type { Subscription } from "@/lib/cabinet-data"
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
import { useEffect, useRef, useState } from "react"

type NavItem = { href: string; icon: typeof LayoutDashboard; labelKey: string }

// Один ровный список без групп «Основное / Продукт / Аккаунт»: подписи групп
// занимали три строки и ничего не объясняли — десять пунктов читаются и так.
const NAV: NavItem[] = [
  { href: "/app/dashboard", icon: LayoutDashboard, labelKey: "dashboard" },
  { href: "/app/agents", icon: Bot, labelKey: "agents" },
  // Was labelled "Prompt Studio" while pointing at the dialog list — the
  // actual prompt studio is the agent playground, reached from an agent.
  { href: "/app/conversations", icon: MessageSquareText, labelKey: "conversations" },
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
  { href: "/app/billing", icon: Wallet, labelKey: "billing" },
  { href: "/app/settings", icon: Settings, labelKey: "settings" },
]

/** Не чаще раза в 30 с: список диалогов — три запроса к базе. */
const WAITING_TTL_MS = 30_000

/**
 * Сколько диалогов ждут человека: передан владельцу, последнее слово за
 * клиентом (одного handoff мало — он остаётся и после ответа оператора).
 * Перепроверяем при переходах между страницами — ответив в «Диалогах»,
 * владелец видит, как бейдж гаснет.
 */
function useWaitingCount(pathname: string, initial: number | null): number {
  // Первое значение приходит с сервера вместе со страницей — без запроса из
  // браузера бейдж виден сразу, а не через полсекунды после загрузки.
  const [count, setCount] = useState(initial ?? 0)
  const last = useRef(initial == null ? 0 : Date.now())
  // biome-ignore lint/correctness/useExhaustiveDependencies: pathname — повод перепроверить
  useEffect(() => {
    if (Date.now() - last.current < WAITING_TTL_MS) return
    last.current = Date.now()
    let alive = true
    api.conversations
      .get({ query: { limit: "50" } })
      .then(({ data }) => {
        if (!alive || !Array.isArray(data)) return
        setCount(data.filter((c) => c.status === "handoff" && c.lastRole === "user").length)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [pathname])
  return count
}

export default function AppSidebar({
  userName,
  userEmail,
  role = null,
  initialWaiting = null,
  initialSubscription = null,
}: {
  userName: string
  userEmail: string
  role?: PlatformRole
  /** Сколько диалогов ждут человека — посчитано на сервере при загрузке. */
  initialWaiting?: number | null
  initialSubscription?: Subscription | null
}) {
  const t = useTranslations("sidebar")
  const tt = useTranslations("topbar")
  const ta = useTranslations("auth")
  const pathname = usePathname()
  const router = useRouter()
  const [loggingOut, setLoggingOut] = useState(false)
  const [logoutError, setLogoutError] = useState("")
  const waiting = useWaitingCount(pathname, initialWaiting)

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
      <SidebarHeader className="px-3 pt-5 pb-3">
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
        <SidebarGroup>
          <SidebarMenu className="gap-0.5">
            {NAV.map((item) => {
              const active = pathname.startsWith(item.href)
              const Icon = item.icon
              const badge = item.labelKey === "conversations" && waiting > 0 ? waiting : 0
              return (
                <SidebarMenuItem key={item.href}>
                  <SidebarMenuButton asChild isActive={active} tooltip={t(item.labelKey)}>
                    <Link href={item.href}>
                      <Icon />
                      <span>{t(item.labelKey)}</span>
                    </Link>
                  </SidebarMenuButton>
                  {badge > 0 && (
                    <SidebarMenuBadge className="top-2.5! right-2 h-[22px] min-w-[22px] rounded-full bg-warning px-1.5 font-mono text-[11px] text-warning-foreground! peer-hover/menu-button:text-warning-foreground">
                      {badge}
                      <span className="sr-only">{t("waitingBadge", { count: badge })}</span>
                    </SidebarMenuBadge>
                  )}
                </SidebarMenuItem>
              )
            })}
          </SidebarMenu>
        </SidebarGroup>

        {/* Консоли — отдельно, за чертой: это инструменты платформы, а не
            кабинет владельца. Developer — только ADMIN_EMAILS (API
            пере-проверяет каждый вызов), поддержка — записи platform_admins. */}
        {(role === "developer" || role === "admin") && (
          <>
            <SidebarSeparator className="mx-3" />
            <SidebarGroup>
              <SidebarMenu>
                <SidebarMenuItem>
                  {role === "developer" ? (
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
                  ) : (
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
                  )}
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarGroup>
          </>
        )}
      </SidebarContent>

      <SidebarFooter className="gap-3.5 pb-4">
        {/* Остаток сообщений — то, из-за чего агент замолкает. Держим на виду,
            а не прячем на странице «Оплаты». */}
        <SidebarQuota initial={initialSubscription} />
        <div className="mx-1 flex items-center gap-2.5 group-data-[collapsible=icon]:mx-0 group-data-[collapsible=icon]:flex-col">
          <Link
            href="/app/settings"
            className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring"
            title={userEmail}
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand text-sm font-extrabold text-brand-foreground">
              {userName.charAt(0).toUpperCase()}
            </span>
            <span className="flex min-w-0 flex-col leading-tight group-data-[collapsible=icon]:hidden">
              <span className="truncate text-sm font-bold">{userName}</span>
              <span className="truncate text-xs text-muted-foreground">{userEmail}</span>
            </span>
          </Link>
          <button
            type="button"
            onClick={logout}
            disabled={loggingOut}
            aria-label={tt("logout")}
            title={tt("logout")}
            className="grid size-11 shrink-0 place-items-center rounded-full border bg-card text-foreground/75 transition-colors hover:border-foreground/30 hover:text-foreground disabled:opacity-50 group-data-[collapsible=icon]:size-9"
          >
            <LogOut className="size-[18px]" />
          </button>
        </div>
        {logoutError && (
          <div
            role="alert"
            className="mx-1 rounded-xl bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive group-data-[collapsible=icon]:hidden"
          >
            {logoutError}
          </div>
        )}
      </SidebarFooter>
    </Sidebar>
  )
}
