import { Skeleton } from "@/components/ui/skeleton"

/**
 * Каркас любой страницы кабинета, пока сервер её собирает.
 *
 * Файла loading.tsx не было ни одного: переход между разделами не показывал
 * НИЧЕГО — старая страница оставалась на экране, потом новая появлялась
 * рывком. При локальных 10-20 мс это незаметно, но у владельца в Ташкенте до
 * сервера во Франкфурте ~90 мс RTT, и клик выглядел как непрожатый.
 *
 * Нарочно нейтральный: заголовок и три блока подходят и настройкам, и базе
 * знаний. Разделы со своей узнаваемой сеткой (панель, диалоги) переопределяют
 * этот файл собственным loading.tsx.
 */
export default function AppLoading() {
  return (
    <output aria-busy="true" className="block space-y-6">
      <div className="mb-8 space-y-2">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-4 w-80" />
      </div>
      <Skeleton className="h-40 w-full rounded-2xl" />
      <Skeleton className="h-56 w-full rounded-2xl" />
    </output>
  )
}
