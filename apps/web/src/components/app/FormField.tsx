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
    // Текст ошибки привязан к полю: иначе скринридер слышит только «неверно»
    // (aria-invalid), но не что именно не так.
    const errorId = error && inputId ? `${inputId}-error` : undefined
    const describedBy = [rest["aria-describedby"], errorId].filter(Boolean).join(" ") || undefined
    return (
      <div className="flex flex-col gap-1.5">
        <label htmlFor={inputId} className="block text-[13px] font-semibold text-foreground/80">
          {label}
        </label>
        <div className="relative">
          <input
            ref={ref}
            id={inputId}
            type={isPassword && show ? "text" : type}
            className={cn(
              "h-12 w-full rounded-[14px] border bg-card px-4 text-[15px] text-foreground placeholder:text-muted-foreground outline-none transition-[border-color,box-shadow] hover:border-foreground/35 focus:border-foreground focus:ring-[3px] focus:ring-ring/25 disabled:opacity-60",
              error ? "border-destructive" : "border-input",
              isPassword && "pr-11",
              className,
            )}
            {...rest}
            aria-invalid={error ? true : rest["aria-invalid"]}
            aria-describedby={describedBy}
          />
          {isPassword && (
            <button
              type="button"
              onClick={() => setShow((s) => !s)}
              aria-label={show ? t("hidePassword") : t("showPassword")}
              className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted-foreground transition-colors hover:text-foreground"
              tabIndex={-1}
            >
              {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          )}
        </div>
        {error && (
          <p id={errorId} className="text-xs text-destructive mt-1">
            {error}
          </p>
        )}
      </div>
    )
  },
)

FormField.displayName = "FormField"
export default FormField
