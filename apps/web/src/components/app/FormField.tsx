"use client"

import { cn } from "@/lib/utils"
import { Eye, EyeOff } from "lucide-react"
import { useTranslations } from "next-intl"
import { forwardRef, useState } from "react"

type Props = React.InputHTMLAttributes<HTMLInputElement> & {
  label: string
  error?: string
}

const FormField = forwardRef<HTMLInputElement, Props>(
  ({ label, error, className, id, type, ...rest }, ref) => {
    const t = useTranslations("common")
    const inputId = id ?? rest.name
    // Пароль: глазик показать/скрыть. Тип поля меняется на text только пока
    // включён показ — автозаполнение и менеджеры паролей видят обычный
    // type="password".
    const isPassword = type === "password"
    const [show, setShow] = useState(false)
    return (
      <div className="space-y-1.5">
        <label
          htmlFor={inputId}
          className="block text-xs font-medium text-foreground/80 uppercase tracking-wider"
        >
          {label}
        </label>
        <div className="relative">
          <input
            ref={ref}
            id={inputId}
            type={isPassword && show ? "text" : type}
            className={cn(
              "w-full h-11 rounded-lg bg-accent/50 border px-4 py-3 text-sm text-foreground placeholder:text-muted-foreground/60",
              "transition-all duration-300 outline-none hover:border-primary/20",
              "focus:border-primary/40 focus:ring-[3px] focus:ring-primary/20 focus:bg-accent",
              error ? "border-destructive/50" : "border-border",
              isPassword && "pr-11",
              className,
            )}
            {...rest}
          />
          {isPassword && (
            <button
              type="button"
              onClick={() => setShow((s) => !s)}
              aria-label={show ? t("hidePassword") : t("showPassword")}
              className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted-foreground transition-colors duration-300 hover:text-foreground"
              tabIndex={-1}
            >
              {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          )}
        </div>
        {error && <p className="text-xs text-destructive mt-1">{error}</p>}
      </div>
    )
  },
)

FormField.displayName = "FormField"
export default FormField
