import { Link } from "@/i18n/routing"
import { cn } from "@/lib/utils"
import { ArrowRight } from "lucide-react"

const VARIANTS = {
  white: "bg-white text-[#181512] hover:shadow-[0_10px_30px_rgba(0,0,0,0.28)]",
  ink: "bg-[var(--lp-ink)] text-[var(--lp-paper)] hover:shadow-[0_14px_40px_-10px_rgba(24,21,18,0.5)]",
  glass: "bg-white/12 text-white border border-white/22 backdrop-blur-md hover:bg-white/22",
  ghost: "text-[var(--lp-ink)] hover:opacity-70",
} as const

const ICON_BG = {
  white: "bg-black/7 text-[#181512]",
  ink: "bg-white/14 text-[var(--lp-paper)]",
  glass: "bg-white/14 text-white",
  ghost: "",
} as const

type Props = {
  href: string
  variant?: keyof typeof VARIANTS
  withArrow?: boolean
  className?: string
  children: React.ReactNode
}

export default function LandingButton({
  href,
  variant = "ink",
  withArrow = false,
  className,
  children,
}: Props) {
  return (
    <Link
      href={href}
      className={cn(
        "group inline-flex items-center gap-2.5 rounded-full text-[0.95rem] font-bold no-underline",
        "transition-all duration-500 ease-[var(--lp-ease)] active:scale-[0.98]",
        withArrow ? "py-2 pl-6 pr-2" : "px-6 py-3",
        VARIANTS[variant],
        className,
      )}
    >
      {children}
      {withArrow && (
        <span
          className={cn(
            "flex h-[34px] w-[34px] items-center justify-center rounded-full",
            "transition-transform duration-500 ease-[var(--lp-ease)]",
            "group-hover:-translate-y-px group-hover:translate-x-0.5 group-hover:scale-105",
            ICON_BG[variant],
          )}
        >
          <ArrowRight className="h-4 w-4" />
        </span>
      )}
    </Link>
  )
}
