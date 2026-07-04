"use client";

import { useTranslations } from "next-intl";
import LocaleSwitcher from "@/components/layout/LocaleSwitcher";
import { Menu, Search, LogOut, ChevronDown } from "lucide-react";
import { useState, useRef, useEffect } from "react";
import { useRouter } from "@/i18n/routing";
import { cn } from "@/lib/utils";
import { signOut } from "@/lib/auth-client";

export default function AppTopbar({
  userName,
  userEmail,
  onMenu,
}: {
  userName: string;
  userEmail: string;
  onMenu: () => void;
}) {
  const t = useTranslations("topbar");
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  async function logout() {
    setLoggingOut(true);
    await signOut();
    router.push("/login");
    router.refresh();
  }

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-4 border-b border-[var(--color-line)] bg-[var(--color-ink)]/80 backdrop-blur-xl px-4 lg:px-8">
      {/* Mobile menu */}
      <button type="button"
        onClick={onMenu}
        className="lg:hidden text-[var(--color-silk)]"
        aria-label="Menu"
      >
        <Menu className="h-5 w-5" />
      </button>

      {/* Search */}
      <div className="hidden sm:flex flex-1 max-w-md items-center gap-2 rounded-lg border border-[var(--color-line)] bg-white/[0.02] px-3 py-2 text-sm text-[var(--color-muted)]">
        <Search className="h-4 w-4" />
        <span>{t("search")}</span>
      </div>

      <div className="flex-1 sm:hidden" />

      {/* Right */}
      <div className="flex items-center gap-3">
        <LocaleSwitcher />

        {/* Profile */}
        <div className="relative" ref={ref}>
          <button type="button"
            onClick={() => setMenuOpen((o) => !o)}
            className="flex items-center gap-2 rounded-full border border-[var(--color-line)] py-1.5 pl-1.5 pr-2.5 hover:border-[var(--color-gold)]/40 transition-colors"
          >
            <span className="h-7 w-7 rounded-full bg-gradient-to-br from-[var(--color-lapis)] to-[var(--color-lapis-deep)] grid place-items-center text-xs font-semibold text-[var(--color-gold-soft)]">
              {userName.charAt(0).toUpperCase()}
            </span>
            <ChevronDown className="h-3.5 w-3.5 text-[var(--color-muted)]" />
          </button>

          {menuOpen && (
            <div className="absolute right-0 mt-2 w-60 rounded-xl border border-[var(--color-line)] bg-[var(--color-ink-2)]/95 backdrop-blur-xl shadow-2xl overflow-hidden z-50">
              <div className="px-4 py-3 border-b border-[var(--color-line)]">
                <div className="text-sm font-medium text-[var(--color-silk)] truncate">
                  {userName}
                </div>
                <div className="text-xs text-[var(--color-muted)] truncate">
                  {userEmail}
                </div>
              </div>
              <button type="button"
                onClick={logout}
                disabled={loggingOut}
                className={cn(
                  "flex w-full items-center gap-2 px-4 py-3 text-sm text-[var(--color-silk)]/80 hover:bg-white/5 hover:text-[var(--color-silk)] transition-colors",
                  loggingOut && "opacity-60"
                )}
              >
                <LogOut className="h-4 w-4" />
                {t("logout")}
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
