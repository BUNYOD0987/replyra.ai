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
          className="block text-xs font-medium text-[var(--color-silk)]/80 uppercase tracking-wider"
        >
          {label}
        </label>
        <input
          ref={ref}
          id={inputId}
          className={cn(
            "w-full rounded-xl bg-white/[0.03] border px-4 py-3 text-sm text-[var(--color-silk)] placeholder:text-[var(--color-muted)]/60",
            "transition-colors focus:outline-none focus:border-[var(--color-gold)]/60 focus:bg-white/[0.05]",
            error
              ? "border-[#ff6b6b]/50"
              : "border-[var(--color-line)] hover:border-[var(--color-line)]",
            className
          )}
          {...rest}
        />
        {error && (
          <p className="text-xs text-[#ff6b6b] mt-1">{error}</p>
        )}
      </div>
    );
  }
);

FormField.displayName = "FormField";
export default FormField;
