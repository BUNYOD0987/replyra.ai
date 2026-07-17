import type * as React from "react"

import { cn } from "@/lib/utils"

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "flex field-sizing-content min-h-20 w-full rounded-lg border border-input bg-white/[0.02] px-3 py-2.5 text-sm shadow-xs transition-all duration-300 outline-none placeholder:text-muted-foreground hover:border-primary/20 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/20 focus-visible:bg-white/[0.04] disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20",
        className,
      )}
      {...props}
    />
  )
}

export { Textarea }
