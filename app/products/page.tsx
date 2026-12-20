import { Suspense } from "react"
import ProductsPageInner from "./page-inner"

export default function ProductsPage() {
  return (
    <Suspense
      fallback={
        <div className="ap mx-auto w-full max-w-[1240px] min-w-0 px-7 py-8 text-sm text-muted-foreground">
          Loading products…
        </div>
      }
    >
      <ProductsPageInner />
    </Suspense>
  )
}
