import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import AppBackdrop from "./AppBackdrop"
import AppSidebar from "./AppSidebar"
import AppTopbar from "./AppTopbar"

export default function AppShell({
  userName,
  userEmail,
  isAdmin = false,
  children,
}: {
  userName: string
  userEmail: string
  isAdmin?: boolean
  children: React.ReactNode
}) {
  return (
    <SidebarProvider>
      {/* Живой фон: инсет прозрачный, базовый цвет темы рисует сам канвас */}
      <AppBackdrop />
      <AppSidebar userName={userName} userEmail={userEmail} isAdmin={isAdmin} />
      <SidebarInset className="relative z-10 bg-transparent">
        <AppTopbar />
        <main className="flex-1 p-4 lg:p-6">{children}</main>
      </SidebarInset>
    </SidebarProvider>
  )
}
