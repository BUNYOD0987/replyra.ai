"use client"

import { useRouter } from "@/i18n/routing"
import { RefreshCw } from "lucide-react"
import { useTranslations } from "next-intl"

/** Retry для error-состояний серверных страниц: перезапрашивает RSC-данные. */
export default function RetryButton() {
  const t = useTranslations("common")
  const router = useRouter()
  return (
    <button
      type="button"
      onClick={() => router.refresh()}
      className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
    >
      <RefreshCw className="h-4 w-4" />
      {t("retry")}
    </button>
  )
}
