import { Suspense } from "react"
import { Skeleton } from "@/components/ui/skeleton"
import OrderDetailsPageInner from "./page-inner"

export default function OrderDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="od-page-wrap" aria-busy="true" aria-live="polite">
          <div className="od od-page mx-auto flex w-full max-w-[1240px] flex-col gap-4 px-4 py-8">
            <Skeleton className="h-10 w-56" aria-label="Loading order" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-72 w-full" />
          </div>
        </div>
      }
    >
      <OrderDetailsPageInner />
    </Suspense>
  )
}
