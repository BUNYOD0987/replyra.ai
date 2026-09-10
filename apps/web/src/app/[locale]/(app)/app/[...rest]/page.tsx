import { notFound } from "next/navigation"

/**
 * Любой неизвестный адрес под /app — опечатка или раздел, которого больше нет.
 * Без этого маршрута Next отдавал общую 404 сайта без меню; так человек видит
 * 404 кабинета (../not-found.tsx) и возвращается в пару нажатий.
 */
export default function UnknownCabinetPage() {
  notFound()
}
