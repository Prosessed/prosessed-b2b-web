"use client"

import "../products/all-products.css"
import { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { Sparkles } from "lucide-react"
import {
  AllProductCard,
  AllProductSkeleton,
} from "@/components/all-products/all-product-card"
import { AllProductsEmpty } from "@/components/all-products/all-products-empty"
import { adaptCatalogProduct } from "@/features/products/all-products-adapter"
import type { CatalogProduct } from "@/features/products/all-products-types"
import { fetchNewArrivals } from "@/lib/api/new-arrivals"
import { useAuth } from "@/lib/auth/context"
import { formatOrderDateShort } from "@/features/orders/my-orders-status"

const PAGE_SIZE = 20

export default function NewArrivalsPage() {
  const router = useRouter()
  const { user, isAuthenticated, isLoading: authLoading } = useAuth()
  const [page, setPage] = useState(1)
  const [items, setItems] = useState<CatalogProduct[]>([])
  const [arrivalDates, setArrivalDates] = useState<Record<string, string>>({})
  const [total, setTotal] = useState(0)
  const [hasNext, setHasNext] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState("")
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    if (authLoading) return
    if (!isAuthenticated || !user) router.push("/login")
  }, [authLoading, isAuthenticated, user, router])

  useEffect(() => {
    if (!user) return
    let cancelled = false

    const load = async () => {
      if (page === 1) setLoading(true)
      else setLoadingMore(true)
      setError("")
      try {
        const result = await fetchNewArrivals({ page, page_size: PAGE_SIZE })
        if (cancelled) return
        const adapted = result.items
          .map((row) => adaptCatalogProduct(row))
          .filter((row) => row.id)
        const dates: Record<string, string> = {}
        for (const row of result.items) {
          const code = typeof row.item_code === "string" ? row.item_code : ""
          const arrived = typeof row.arrival_date === "string" ? row.arrival_date : ""
          if (code && arrived) dates[code] = arrived
        }
        setItems((prev) => (page === 1 ? adapted : [...prev, ...adapted]))
        setArrivalDates((prev) => (page === 1 ? dates : { ...prev, ...dates }))
        setTotal(result.pagination.total_records)
        setHasNext(result.pagination.has_next_page)
      } catch (err) {
        if (cancelled) return
        setError(err instanceof Error ? err.message : "Could not load new arrivals")
      } finally {
        if (!cancelled) {
          setLoading(false)
          setLoadingMore(false)
        }
      }
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [user, page, reloadKey])

  const shown = items.length
  const countLabel = useMemo(() => {
    if (loading) return "Loading new arrivals"
    return `Showing ${shown.toLocaleString("en-AU")} of ${total.toLocaleString("en-AU")} items`
  }, [loading, shown, total])

  const handleLoadMore = () => {
    if (!hasNext || loadingMore) return
    // Retry the failed page instead of skipping past it.
    if (error) {
      setReloadKey((current) => current + 1)
      return
    }
    setPage((current) => current + 1)
  }

  if (authLoading || !user) {
    return (
      <div className="ap mx-auto w-full max-w-[1240px] min-w-0 px-7 py-8" aria-busy="true">
        <div className="ap-grid">
          {Array.from({ length: 8 }).map((_, index) => (
            <AllProductSkeleton key={`new-arrivals-auth-${index}`} />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="ap mx-auto w-full max-w-[1240px] min-w-0 bg-background px-7 py-8">
      <main>
        <div className="ap-head">
          <div className="ap-ttl">
            <div>
              <h1>New arrivals</h1>
              <div className="ap-count" aria-live="polite">
                {countLabel}
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                Items received on submitted purchase receipts in the last 2 months
              </p>
            </div>
          </div>
        </div>

        <div className={`ap-grid${!loading && items.length === 0 ? " is-empty" : ""}`}>
          {error && items.length === 0 ? (
            <div className="ap-error">
              <p>Could not load new arrivals.</p>
              <button
                type="button"
                onClick={() => {
                  setPage(1)
                  setReloadKey((current) => current + 1)
                }}
              >
                Retry
              </button>
            </div>
          ) : null}

          {!loading && !error && items.length === 0 ? (
            <AllProductsEmpty variant="filters" />
          ) : null}

          {loading
            ? Array.from({ length: 8 }).map((_, index) => (
                <AllProductSkeleton key={`new-arrivals-load-${index}`} />
              ))
            : items.map((product) => (
                <div key={product.id} className="min-w-0">
                  <AllProductCard product={product} />
                  {arrivalDates[product.id] ? (
                    <p className="mt-2 flex items-center gap-1.5 text-sm text-muted-foreground">
                      <Sparkles size={12} strokeWidth={1.8} aria-hidden="true" />
                      Arrived {formatOrderDateShort(arrivalDates[product.id])}
                    </p>
                  ) : null}
                </div>
              ))}

          {loadingMore
            ? Array.from({ length: 4 }).map((_, index) => (
                <AllProductSkeleton key={`new-arrivals-more-${index}`} />
              ))
            : null}
        </div>

        <div className="ap-more">
          {error && items.length > 0 ? <span role="alert">Could not load more items.</span> : null}
          {hasNext && !loading ? (
            <button
              type="button"
              className="ap-load-more"
              onClick={handleLoadMore}
              aria-label="Load more new arrivals"
            >
              Load more
            </button>
          ) : null}
          {!loading && !hasNext && items.length > 0 ? (
            <span>
              You&apos;ve reached the end · {total.toLocaleString("en-AU")} items
            </span>
          ) : null}
        </div>
      </main>
    </div>
  )
}
