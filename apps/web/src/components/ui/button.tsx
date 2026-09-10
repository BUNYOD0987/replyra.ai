import { cn } from "@/lib/utils"
import { type VariantProps, cva } from "class-variance-authority"
import { Slot } from "radix-ui"
import type * as React from "react"

/**
 * Кнопки «Мессенджера» (C): пилюли, основная — чёрная, ссылка — зелёная.
 *
 * Что изменилось против прежней системы и почему:
 * - основная больше не золотая со свечением: золото теперь только знак бренда,
 *   а действие одно и узнаётся по цвету ink на любом экране;
 * - прозрачная подсвечивалась белым 4 % — на светлой теме это невидимо, и
 *   кликабельная строка выглядела статичной. Теперь foreground 6 %;
 * - маленькая была 32 px — палец промахивался. Минимум теперь 40, обычная 44;
 * - `danger` — первый шаг опасного действия (контурная), `destructive` —
 *   только подтверждение, когда уже названо, что пропадёт.
 */
const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full text-[15px] font-semibold transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 [&_svg]:shrink-0 active:scale-[0.98]",
  {
    variants: {
      variant: {
        default: "bg-primary font-bold text-primary-foreground hover:bg-primary/85",
        // Оставлено для совместимости: раньше золотой градиент первых шагов.
        gradient: "bg-primary font-bold text-primary-foreground hover:bg-primary/85",
        secondary: "bg-secondary text-secondary-foreground hover:bg-foreground/[0.09]",
        outline: "border-[1.5px] border-input bg-card text-foreground hover:border-foreground/40",
        ghost: "text-foreground/80 hover:bg-foreground/[0.06] hover:text-foreground",
        danger:
          "border-[1.5px] border-destructive/35 bg-card text-destructive hover:bg-destructive/[0.06]",
        destructive: "bg-destructive font-bold text-destructive-foreground hover:bg-destructive/90",
        success: "bg-success font-bold text-success-foreground hover:bg-success/90",
        link: "font-bold text-link underline-offset-4 hover:underline",
      },
      size: {
        default: "h-11 px-5",
        sm: "h-10 px-4 text-sm",
        lg: "h-14 px-7 text-[17px]",
        xl: "h-14 px-8 text-[17px]",
        icon: "size-11",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
)

function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "button"
  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
