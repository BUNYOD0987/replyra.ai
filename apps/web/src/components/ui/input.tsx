import type * as React from "react"

import { cn } from "@/lib/utils"

/** Поле «Мессенджера»: 48 px под палец, скругление 14 px, белое на сером фоне. */

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "h-12 w-full min-w-0 rounded-[14px] border border-input bg-card px-4 text-[15px] text-foreground transition-[border-color,box-shadow] outline-none selection:bg-primary selection:text-primary-foreground file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50",
        "hover:border-foreground/35",
        // Фокус — рамка цвета текста плюс мягкое зелёное кольцо: видно и на
        // белой карточке, и на сером фоне страницы.
        "focus-visible:border-foreground focus-visible:ring-[3px] focus-visible:ring-ring/25",
        "aria-invalid:border-destructive aria-invalid:ring-destructive/20",
        className,
      )}
      {...props}
    />
  )
}

export { Input }
