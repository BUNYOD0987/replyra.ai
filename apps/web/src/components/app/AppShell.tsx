import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import type { Subscription } from "@/lib/cabinet-data"
import type { PlatformRole } from "@/lib/platform-role"
import AppSidebar from "./AppSidebar"
import AppTopbar from "./AppTopbar"
import MobileNav from "./MobileNav"
import SessionExpiredNotice from "./SessionExpiredNotice"
import { WaitingCountProvider } from "./WaitingCount"

export default function AppShell({
  userName,
  userEmail,
  role = null,
  initialWaiting = null,
  initialSubscription = null,
  children,
}: {
  userName: string
  userEmail: string
  role?: PlatformRole
  initialWaiting?: number | null
  initialSubscription?: Subscription | null
  children: React.ReactNode
}) {
  return (
    <SidebarProvider>
      <WaitingCountProvider initial={initialWaiting}>
        <AppSidebar
          userName={userName}
          userEmail={userEmail}
          role={role}
          initialSubscription={initialSubscription}
        />
        <SidebarInset className="bg-background">
          <AppTopbar />
          <SessionExpiredNotice />
          {/* --app-bottom-nav — высота нижней панели телефона (MobileNav:
              h-16 + рамка 1px + вырез экрана снизу). Отступ main на неё
              опирается, чтобы панель не закрывала конец страницы: прежние
              pb-24 не учитывали safe-area. (env() работает, только если у
              viewport есть viewport-fit=cover; без него вырез = 0.) Той же
              переменной считает высоту песочница — её поле ввода обязано
              помещаться над панелью; поменял отступ — поправь и там. */}
          <main className="flex-1 px-4 pt-6 pb-[calc(var(--app-bottom-nav)_+_2rem)] [--app-bottom-nav:calc(4rem_+_1px_+_env(safe-area-inset-bottom))] md:pb-8 md:[--app-bottom-nav:0px] lg:px-10 lg:py-8">
            {children}
          </main>
        </SidebarInset>
        <MobileNav />
      </WaitingCountProvider>
    </SidebarProvider>
  )
}
