import { Suspense } from "react"
import MyOrdersPageInner from "./page-inner"

export default function OrdersPage() {
  return (
    <Suspense
      fallback={
        <div className="mo mo-page mx-auto w-full max-w-[1240px] px-4 py-8 font-sans text-sm text-muted-foreground">
          Loading orders…
        </div>
      }
    >
      <MyOrdersPageInner />
    </Suspense>
  )
}