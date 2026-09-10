import { cn } from "@/lib/utils"
import { type VariantProps, cva } from "class-variance-authority"
import type * as React from "react"

/** Метка-пилюля «Мессенджера»: 26 px, жирный 12. Цвет — только по смыслу статуса. */
const badgeVariants = cva(
  "inline-flex h-[26px] items-center gap-1.5 rounded-full border border-transparent px-2.5 text-xs font-bold whitespace-nowrap",
  {
    variants: {
      variant: {
        default: "bg-secondary text-foreground/80",
        secondary: "bg-secondary text-foreground/80",
        outline: "border-border text-foreground",
        success: "bg-online-soft text-link",
        warning: "bg-warning/12 text-warning",
        destructive: "bg-destructive/10 text-destructive",
        // Бывший золотой градиент: золото — только знак бренда, поэтому мягкая заливка.
        gradient: "bg-brand/20 text-foreground",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
)

function Badge({
  className,
  variant,
  ...props
}: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return <span data-slot="badge" className={cn(badgeVariants({ variant, className }))} {...props} />
}

export { Badge, badgeVariants }
