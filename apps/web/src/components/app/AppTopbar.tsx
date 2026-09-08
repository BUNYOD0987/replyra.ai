"use client"

import ThemeToggle from "@/components/app/ThemeToggle"
import LocaleSwitcher from "@/components/layout/LocaleSwitcher"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Separator } from "@/components/ui/separator"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { Link } from "@/i18n/routing"
import { Bot, Plug, Plus, Upload } from "lucide-react"
import { useTranslations } from "next-intl"

export default function AppTopbar() {
  const t = useTranslations("topbar")

  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-3 border-b bg-background/80 px-4 backdrop-blur-sm">
      <SidebarTrigger
        className="-ml-1"
        srLabel={t("toggleSidebar")}
        srLabelExpand={t("openSidebar")}
      />
      <Separator orientation="vertical" className="mr-1 h-5" />

      <div className="flex-1" />

      <div className="flex items-center gap-2">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="sm" className="gap-1.5" aria-label={t("quickCreate")}>
              <Plus className="size-4" />
              <span className="hidden sm:inline">{t("quickCreate")}</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem asChild>
              <Link href="/app/agents/new">
                <Bot className="size-4" /> {t("newAgent")}
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href="/app/knowledge">
                <Upload className="size-4" /> {t("uploadDoc")}
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href="/app/integrations">
                <Plug className="size-4" /> {t("connectChannel")}
              </Link>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <ThemeToggle />
        <LocaleSwitcher variant="app" />
      </div>
    </header>
  )
}
