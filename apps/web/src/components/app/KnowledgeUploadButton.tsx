"use client"

import { KNOWLEDGE_UPLOAD } from "@/components/app/KnowledgeManager"
import { Button } from "@/components/ui/button"
import { Upload } from "lucide-react"

/** «Загрузить файл» в шапке: чаще всего в базу кладут прайс файлом. */
export default function KnowledgeUploadButton({ label }: { label: string }) {
  return (
    <Button onClick={() => window.dispatchEvent(new Event(KNOWLEDGE_UPLOAD))}>
      <Upload className="size-4" />
      {label}
    </Button>
  )
}
