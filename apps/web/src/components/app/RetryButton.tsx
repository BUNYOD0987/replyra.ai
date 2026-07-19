"use client"

import { Button } from "@/components/ui/button"
import { useRouter } from "@/i18n/routing"
import { RefreshCw } from "lucide-react"
import { useTranslations } from "next-intl"

/** Retry для error-состояний серверных страниц: перезапрашивает RSC-данные. */
export default function RetryButton() {
  const t = useTranslations("common")
  const router = useRouter()
  return (
    <Button onClick={() => router.refresh()}>
      <RefreshCw className="h-4 w-4" />
      {t("retry")}
    </Button>
  )
}
