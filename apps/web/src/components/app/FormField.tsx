"use client";

import { forwardRef } from "react";
import { cn } from "@/lib/utils";

type Props = React.InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  error?: string;
};

const FormField = forwardRef<HTMLInputElement, Props>(
  ({ label, error, className, id, ...rest }, ref) => {
    const inputId = id ?? rest.name;
    return (
      <div className="space-y-1.5">
        <label
          htmlFor={inputId}
          className="block text-xs font-medium text-foreground/80 uppercase tracking-wider"
        >
          {label}
        </label>
        <input
          ref={ref}
          id={inputId}
          className={cn(
            "w-full h-11 rounded-lg bg-accent/50 border px-4 py-3 text-sm text-foreground placeholder:text-muted-foreground/60",
            "transition-all duration-300 outline-none hover:border-primary/20",
            "focus:border-primary/40 focus:ring-[3px] focus:ring-primary/20 focus:bg-accent",
            error
              ? "border-destructive/50"
              : "border-border",
            className
          )}
          {...rest}
        />
        {error && (
          <p className="text-xs text-destructive mt-1">{error}</p>
        )}
      </div>
    );
  }
);

FormField.displayName = "FormField";
export default FormField;
