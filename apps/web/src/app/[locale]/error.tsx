"use client"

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
      <div className="mb-4 grid h-14 w-14 place-items-center rounded-2xl border border-border bg-accent/50 text-warning">
        <AlertTriangle className="h-6 w-6" strokeWidth={1.5} />
      </div>
      <h1 className="text-lg font-semibold text-foreground">{t("title")}</h1>
      <p className="mt-2 max-w-sm text-sm text-muted-foreground">{t("desc")}</p>
      <button
        type="button"
        onClick={reset}
        className="mt-6 inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
      >
        <RefreshCw className="h-4 w-4" /> {t("retry")}
      </button>
      {error.digest && (
        <p className="mt-4 font-mono text-[11px] text-muted-foreground/70">
          {t("code")}: {error.digest}
        </p>
      )}
    </div>
  )
}
