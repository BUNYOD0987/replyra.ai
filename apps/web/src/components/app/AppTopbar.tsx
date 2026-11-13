"use client"

import CommandPalette from "@/components/app/CommandPalette"
import NotificationBell from "@/components/app/NotificationBell"
import ThemeToggle from "@/components/app/ThemeToggle"
import LocaleSwitcher from "@/components/layout/LocaleSwitcher"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { Link } from "@/i18n/routing"
import { Bot, ChevronDown, Plug, Plus, Upload } from "lucide-react"
import { useTranslations } from "next-intl"

/**
 * Верхняя полоса кабинета. «Создать» — серая, а не чёрная: чёрная кнопка на
 * экране одна, и это главное действие самой страницы, а не шапки.
 */
export default function AppTopbar() {
  const t = useTranslations("topbar")

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center gap-2.5 border-b bg-background/90 px-4 backdrop-blur-sm lg:px-8">
      <SidebarTrigger
        className="-ml-1 size-10 rounded-full"
        srLabel={t("toggleSidebar")}
        srLabelExpand={t("openSidebar")}
      />

      <CommandPalette />

      <div className="flex-1" />

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="secondary" size="sm" aria-label={t("quickCreate")}>
            <Plus className="size-[17px]" />
            <span className="hidden sm:inline">{t("quickCreate")}</span>
            <ChevronDown className="hidden size-4 sm:block" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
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
      <NotificationBell />
      <LocaleSwitcher />
      <ThemeToggle />
    </header>
  )
}
