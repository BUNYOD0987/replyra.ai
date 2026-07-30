"use client"

import AgentForm from "@/components/app/AgentForm"
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { useRouter } from "@/i18n/routing"
import { Plus } from "lucide-react"
import { useTranslations } from "next-intl"
import { useState } from "react"

export default function NewAgentSheet({ label }: { label: string }) {
  const t = useTranslations("agents")
  const tc = useTranslations("common")
  const router = useRouter()
  const [open, setOpen] = useState(false)

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 transition-colors">
        <Plus className="h-4 w-4" />
        {label}
      </SheetTrigger>
      <SheetContent
        side="right"
        className="w-full overflow-y-auto sm:max-w-lg"
        closeLabel={tc("close")}
      >
        <SheetHeader>
          <SheetTitle>{t("newTitle")}</SheetTitle>
        </SheetHeader>
        <div className="px-4 pb-6">
          <AgentForm
            frameless
            onSuccess={() => {
              setOpen(false)
              router.refresh()
            }}
            onCancel={() => setOpen(false)}
          />
        </div>
      </SheetContent>
    </Sheet>
  )
}
