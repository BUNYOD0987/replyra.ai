"use client"

import { Button } from "@/components/ui/button"
import { AlertTriangle, RefreshCw } from "lucide-react"
import { useTranslations } from "next-intl"
import { useEffect } from "react"

/**
 * What the customer sees when a page throws.
 *
 * There was no error boundary anywhere in the app: a failing server component
 * produced the platform's default crash page — untranslated, unbranded, with
 * no way forward and no record that it happened. For a product sold to
 * businesses in Uzbekistan, that page is also in the wrong language.
 */
export default function LocaleError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  const t = useTranslations("errorPage")

  useEffect(() => {
    // The digest is the only handle that ties this crash to the server log,
    // so it must reach somewhere a human will look.
    console.error("[page]", error.digest ?? "", error.message)
  }, [error])

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center px-6 text-center">
      <div className="mb-5 grid size-14 place-items-center rounded-full border bg-card text-warning">
        <AlertTriangle className="size-6" strokeWidth={1.8} aria-hidden />
      </div>
      <h1 className="text-[26px] leading-tight font-extrabold tracking-[-0.025em] text-balance text-foreground">
        {t("title")}
      </h1>
      <p className="mt-2.5 max-w-sm text-[15px] leading-normal text-foreground/75">{t("desc")}</p>
      <Button type="button" onClick={reset} className="mt-7">
        <RefreshCw aria-hidden /> {t("retry")}
      </Button>
      {error.digest && (
        <p className="mt-4 font-mono text-[11px] text-muted-foreground/70">
          {t("code")}: {error.digest}
        </p>
      )}
    </div>
  )
}
