"use client";

import { useTranslations } from "next-intl";
import LocaleSwitcher from "@/components/layout/LocaleSwitcher";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Separator } from "@/components/ui/separator";
import { Search } from "lucide-react";

export default function AppTopbar() {
  const t = useTranslations("topbar");

  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-3 border-b border-border bg-background/70 px-4 backdrop-blur-2xl before:absolute before:inset-x-0 before:bottom-0 before:h-px before:bg-gradient-to-r before:from-transparent before:via-primary/20 before:to-transparent">
      <SidebarTrigger className="-ml-1" />
      <Separator orientation="vertical" className="mr-1 h-5" />

      <div className="hidden max-w-md flex-1 items-center gap-2 rounded-lg border border-border bg-white/[0.02] px-3 py-1.5 text-sm text-muted-foreground transition-all duration-300 hover:border-primary/20 hover:bg-white/[0.03] sm:flex">
        <Search className="h-4 w-4" />
        <span>{t("search")}</span>
      </div>

      <div className="flex-1 sm:hidden" />

      <div className="flex items-center gap-3">
        <LocaleSwitcher />
      </div>
    </header>
  );
}
