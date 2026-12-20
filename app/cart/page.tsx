import { Suspense } from "react"
import CartPageInner from "./page-inner"

export default function CartPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-[1240px] px-7 py-8 text-sm text-muted-foreground">
          Loading cart…
        </div>
      }
    >
      <CartPageInner />
    </Suspense>
  )
}
