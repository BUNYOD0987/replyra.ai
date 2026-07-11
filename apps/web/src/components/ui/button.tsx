import { cn } from "@/lib/utils"
import { type VariantProps, cva } from "class-variance-authority"
import { Slot } from "radix-ui"
import type * as React from "react"

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium transition-all duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-0 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 [&_svg]:shrink-0 active:scale-[0.97]",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground hover:bg-primary/90 hover:shadow-[0_0_30px_-8px_rgba(242,198,97,0.45)]",
        gradient:
          "text-primary-foreground hover:shadow-[0_0_30px_-8px_rgba(242,198,97,0.5)] [background:linear-gradient(135deg,var(--color-gold)_0%,var(--color-gold-deep)_100%)] hover:[background:linear-gradient(135deg,var(--color-gold-soft)_0%,var(--color-gold)_100%)]",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-secondary/80",
        outline:
          "border border-border bg-transparent hover:bg-white/[0.04] hover:text-foreground hover:border-primary/30",
        ghost:
          "hover:bg-white/[0.04] hover:text-foreground",
        destructive:
          "bg-destructive text-destructive-foreground hover:bg-destructive/90 hover:shadow-[0_0_30px_-8px_rgba(255,107,107,0.4)]",
        success:
          "bg-success text-success-foreground hover:bg-success/90 hover:shadow-[0_0_30px_-8px_rgba(61,220,132,0.4)]",
        link:
          "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-8 rounded-md px-3 text-xs",
        lg: "h-12 rounded-xl px-6 text-base",
        xl: "h-14 rounded-xl px-8 text-base font-semibold",
        icon: "size-10",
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
