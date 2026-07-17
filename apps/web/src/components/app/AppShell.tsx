import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import AppSidebar from "./AppSidebar"
import AppTopbar from "./AppTopbar"

export default function AppShell({
  userName,
  userEmail,
  children,
}: {
  userName: string
  userEmail: string
  children: React.ReactNode
}) {
  return (
    <SidebarProvider>
      <AppSidebar userName={userName} userEmail={userEmail} />
      <SidebarInset>
        <AppTopbar />
        <main className="flex-1 p-4 lg:p-6">{children}</main>
      </SidebarInset>
    </SidebarProvider>
  )
}
