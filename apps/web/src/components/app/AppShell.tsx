import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import type { Subscription } from "@/lib/cabinet-data"
import type { PlatformRole } from "@/lib/platform-role"
import AppSidebar from "./AppSidebar"
import AppTopbar from "./AppTopbar"
import MobileNav from "./MobileNav"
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
          {/* pb-24 на телефоне — место под нижнюю панель, чтобы она не
              закрывала последние строки страницы. */}
          <main className="flex-1 px-4 pt-6 pb-24 md:pb-8 lg:px-10 lg:py-8">{children}</main>
        </SidebarInset>
        <MobileNav />
      </WaitingCountProvider>
    </SidebarProvider>
  )
}
