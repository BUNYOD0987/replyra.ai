"use client"

import { Button } from "@/components/ui/button"
import { Link } from "@/i18n/routing"
import { Compass } from "lucide-react"
import { useTranslations } from "next-intl"

/**
 * 404 внутри кабинета — с меню, а не на пустом экране.
 *
 * Сюда попадают удалённый агент по старой ссылке, консоль у того, кому она не
 * положена, и опечатка в адресе (её ловит соседний [...rest]). Раньше всё это
 * рисовала общая страница сайта — без меню и в ночных цветах прежнего дизайна,
 * и выйти обратно в кабинет можно было только через адресную строку.
 *
 * Клиентский компонент намеренно: not-found не получает params, и серверный
 * getTranslations здесь не знает языка — /ru показывал узбекский текст.
 * Провайдер кабинета язык знает.
 */
export default function CabinetNotFound() {
  const t = useTranslations("errorPage")
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center text-center">
      <div className="mb-5 grid size-14 place-items-center rounded-full border bg-card text-muted-foreground">
        <Compass className="size-6" strokeWidth={1.8} aria-hidden />
      </div>
      <div className="font-mono text-[13px] text-muted-foreground">404</div>
      <h1 className="mt-2 text-[26px] leading-tight font-extrabold tracking-[-0.025em] text-balance text-foreground md:text-[30px]">
        {t("notFoundTitle")}
      </h1>
      <p className="mt-2.5 text-[15px] leading-normal text-foreground/75">{t("notFoundDesc")}</p>
      <Button asChild className="mt-7">
        <Link href="/app/dashboard">{t("notFoundHome")}</Link>
      </Button>
    </div>
  )
}
