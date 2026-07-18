import AppShell from "@/components/app/AppShell"
import { getUser, isAdminServer } from "@/lib/auth-server"
import { setRequestLocale } from "next-intl/server"
import { redirect } from "next/navigation"

type Props = {
  children: React.ReactNode
  params: Promise<{ locale: string }>
}

export default async function AppLayout({ children, params }: Props) {
  const { locale } = await params
  setRequestLocale(locale)

  const user = await getUser()
  if (!user) {
    redirect(`/${locale}/login`)
  }
  const isAdmin = await isAdminServer()

  return (
    <AppShell userName={user.name} userEmail={user.email} isAdmin={isAdmin}>
      {children}
    </AppShell>
  )
}
