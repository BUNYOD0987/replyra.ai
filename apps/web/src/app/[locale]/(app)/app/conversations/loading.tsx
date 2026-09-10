import { Skeleton } from "@/components/ui/skeleton"

/** Две колонки инбокса: узкий список слева, переписка справа. */
export default function ConversationsLoading() {
  return (
    <output aria-busy="true" className="block">
      <div className="mb-8 space-y-2">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-4 w-72" />
      </div>
      <div className="grid grid-cols-1 gap-4 lg:h-[calc(100dvh-13rem)] lg:min-h-[26rem] lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        <div className="space-y-px overflow-hidden rounded-[20px] border bg-card p-3 lg:self-start">
          {[0, 1, 2, 3, 4, 5].map((row) => (
            <div key={row} className="flex items-start gap-3 py-2.5">
              <Skeleton className="h-8 w-8 shrink-0 rounded-full" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <Skeleton className="h-3 w-32" />
                <Skeleton className="h-2.5 w-full" />
              </div>
            </div>
          ))}
        </div>
        <Skeleton className="h-[70dvh] min-h-[20rem] rounded-2xl lg:h-full" />
      </div>
    </output>
  )
}
