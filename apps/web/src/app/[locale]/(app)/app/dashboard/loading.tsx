import { Skeleton } from "@/components/ui/skeleton"

/** Каркас повторяет сетку панели: полоса метрик, график с боковой колонкой,
 *  таблица. Совпадение формы — то, ради чего скелетон вообще нужен: иначе
 *  контент «переезжает» при появлении. */
export default function DashboardLoading() {
  return (
    <output aria-busy="true" className="block space-y-6">
      <div className="mb-8 space-y-2">
        <Skeleton className="h-8 w-72" />
        <Skeleton className="h-4 w-64" />
      </div>

      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border bg-border lg:grid-cols-4">
        {["chats", "contacts", "agents", "latency"].map((key) => (
          <div key={key} className="space-y-2 bg-card px-5 py-4">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-7 w-12" />
            <Skeleton className="h-3 w-32" />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Skeleton className="h-80 rounded-xl lg:col-span-2" />
        <div className="space-y-4">
          <Skeleton className="h-44 rounded-xl" />
          <Skeleton className="h-56 rounded-xl" />
        </div>
      </div>

      <Skeleton className="h-64 w-full rounded-xl" />
    </output>
  )
}
