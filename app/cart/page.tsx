import { Suspense } from "react"
import { Skeleton } from "@/components/ui/skeleton"
import CartPageInner from "./page-inner"

export default function CartPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto flex max-w-[1240px] flex-col gap-4 px-7 py-8" aria-busy="true">
          <Skeleton className="h-8 w-44" aria-label="Loading cart" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      }
    >
      <CartPageInner />
    </Suspense>
  )
}
