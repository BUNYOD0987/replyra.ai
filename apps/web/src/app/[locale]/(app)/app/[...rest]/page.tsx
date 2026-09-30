import { buildAppPageMetadata } from "@/lib/seo"
import { notFound } from "next/navigation"

// Во вкладке — «404», а не общий заголовок сайта над «Такой страницы нет».
// Сама страница 404 кабинета клиентская, metadata у неё нет (../not-found.tsx).
export const metadata = buildAppPageMetadata("404")

/**
 * Любой неизвестный адрес под /app — опечатка или раздел, которого больше нет.
 * Без этого маршрута Next отдавал общую 404 сайта без меню; так человек видит
 * 404 кабинета (../not-found.tsx) и возвращается в пару нажатий.
 */
export default function UnknownCabinetPage() {
  notFound()
}
