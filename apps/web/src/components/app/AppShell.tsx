import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import type { PlatformRole } from "@/lib/platform-role"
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
      <AppSidebar userName={userName} userEmail={userEmail} role={role} />
      <SidebarInset className="bg-background">
        <AppTopbar />
        <main className="flex-1 px-4 py-6 lg:px-10 lg:py-8">{children}</main>
      </SidebarInset>
    </SidebarProvider>
  )
}
