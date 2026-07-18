import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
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
      <AppSidebar userName={userName} userEmail={userEmail} isAdmin={isAdmin} />
      <SidebarInset>
        <AppTopbar />
        <main className="flex-1 p-4 lg:p-6">{children}</main>
      </SidebarInset>
    </SidebarProvider>
  )
}
