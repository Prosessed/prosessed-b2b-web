import { Suspense } from "react"
import { Skeleton } from "@/components/ui/skeleton"
import MyOrdersPageInner from "./page-inner"

export default function OrdersPage() {
  return (
    <Suspense
      fallback={
        <div
          className="mo mo-page mx-auto flex w-full max-w-[1240px] flex-col gap-4 px-4 py-8"
          aria-busy="true"
          aria-live="polite"
        >
          <Skeleton className="h-8 w-40" aria-label="Loading orders" />
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      }
    >
      <MyOrdersPageInner />
    </Suspense>
  )
}