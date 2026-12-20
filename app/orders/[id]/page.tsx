import { Suspense } from "react"
import OrderDetailsPageInner from "./page-inner"

export default function OrderDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="od-page-wrap">
          <div className="od od-page mx-auto w-full max-w-[1240px] px-4 py-8 text-sm text-muted-foreground">
            Loading order…
          </div>
        </div>
      }
    >
      <OrderDetailsPageInner />
    </Suspense>
  )
}
