"use client"

import { useWaitingCount } from "@/components/app/WaitingCount"
import { useSidebar } from "@/components/ui/sidebar"
import { Link, usePathname } from "@/i18n/routing"
import { cn } from "@/lib/utils"
import { BookOpen, Bot, LayoutDashboard, Menu, MessageSquareText } from "lucide-react"
import { useTranslations } from "next-intl"

const TABS = [
  { href: "/app/dashboard", icon: LayoutDashboard, key: "dashboard" },
  { href: "/app/conversations", icon: MessageSquareText, key: "conversations" },
  { href: "/app/agents", icon: Bot, key: "agents" },
  { href: "/app/knowledge", icon: BookOpen, key: "knowledge" },
] as const

/**
 * Нижняя панель кабинета на телефоне.
 *
 * Владельцы магазинов в Узбекистане работают с телефона, а меню пряталось за
 * гамбургером в углу: чтобы ответить клиенту, надо было открыть меню, найти
 * «Диалоги» и закрыть его. Четыре главных раздела теперь под большим пальцем,
 * «Ещё» открывает полное меню. На планшете и шире её нет — там меню слева.
 *
 * Высота (h-16 + рамка + safe-area) продублирована переменной
 * --app-bottom-nav в AppShell: поменял здесь — поправь и там.
 */
export default function MobileNav() {
  const t = useTranslations("sidebar")
  const pathname = usePathname()
  const waiting = useWaitingCount()
  const { openMobile, setOpenMobile } = useSidebar()

  return (
    <nav
      aria-label={t("mobileNav")}
      className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
    >
      {TABS.map(({ href, icon: Icon, key }) => {
        const active = pathname.startsWith(href)
        const badge = key === "conversations" && waiting > 0 ? waiting : 0
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors",
              active ? "text-foreground" : "text-muted-foreground",
            )}
          >
            <span className="relative">
              <Icon className="size-[22px]" strokeWidth={active ? 2.2 : 1.8} aria-hidden />
              {badge > 0 && (
                <span className="absolute -top-1.5 -right-2.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-warning px-1 font-mono text-[10px] text-warning-foreground">
                  {badge}
                </span>
              )}
            </span>
            {/* Короткие подписи: полные («Boshqaruv paneli», «Bilimlar bazasi»)
                на телефоне обрезались многоточием. */}
            <span className="max-w-full truncate px-1">{t(`short.${key}`)}</span>
          </Link>
        )
      })}
      <button
        type="button"
        onClick={() => setOpenMobile(true)}
        aria-haspopup="dialog"
        aria-expanded={openMobile}
        className="flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-semibold text-muted-foreground"
      >
        <Menu className="size-[22px]" strokeWidth={1.8} aria-hidden />
        {t("more")}
      </button>
    </nav>
  )
}
