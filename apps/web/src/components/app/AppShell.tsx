import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import type { PlatformRole } from "@/lib/platform-role"
import AppBackdrop from "./AppBackdrop"
import AppSidebar from "./AppSidebar"
import AppTopbar from "./AppTopbar"

export default function AppShell({
  userName,
  userEmail,
  role = null,
  children,
}: {
  userName: string
  userEmail: string
  role?: PlatformRole
  children: React.ReactNode
}) {
  return (
    <SidebarProvider>
      {/* Живой фон: инсет прозрачный, базовый цвет темы рисует сам канвас */}
      <AppBackdrop />
      <AppSidebar userName={userName} userEmail={userEmail} role={role} />
      <SidebarInset className="relative z-10 bg-transparent">
        <AppTopbar />
        <main className="flex-1 p-4 lg:p-6">{children}</main>
      </SidebarInset>
    </SidebarProvider>
  )
}
