import { Suspense } from "react"
import { AllProductSkeleton } from "@/components/all-products/all-product-card"
import ProductsPageInner from "./page-inner"

export default function ProductsPage() {
  return (
    <Suspense
      fallback={
        <div
          className="ap mx-auto w-full max-w-[1240px] min-w-0 px-7 py-8"
          aria-busy="true"
          aria-live="polite"
        >
          <div className="ap-grid">
            {Array.from({ length: 8 }).map((_, index) => (
              <AllProductSkeleton key={`products-fallback-${index}`} />
            ))}
          </div>
        </div>
      }
    >
      <ProductsPageInner />
    </Suspense>
  )
}
