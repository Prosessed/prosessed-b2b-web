"use client"

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { toast } from "sonner"
import { Skeleton } from "@/components/ui/skeleton"
import { MyOrdersCard } from "@/components/orders/my-orders-card"
import { MyOrdersEmpty } from "@/components/orders/my-orders-empty"
import { MyOrdersSidebar } from "@/components/orders/my-orders-sidebar"
import { MyOrdersTrackDialog } from "@/components/orders/my-orders-track-dialog"
import {
  adaptOrderDetailsIntoMyOrder,
  adaptSalesOrderListRow,
} from "@/features/orders/my-orders-adapter"
import {
  applyClientMyOrderFilters,
  countActiveSidebarFilters,
  dateChipLabel,
  defaultMyOrdersFilters,
  myOrdersFiltersToQuery,
  pages,
  parseMyOrdersFiltersFromSearchParams,
  totalOptionLabel,
} from "@/features/orders/my-orders-filters"
import type { MyOrder, MyOrdersFilters } from "@/features/orders/my-orders-types"
import { statusLabel } from "@/features/orders/my-orders-types"
import {
  fetchOrderDetailsOnce,
  useItemImageMap,
  useSalesPersonOrders,
  useWarehousesByCustomerBranch,
} from "@/lib/api/hooks"
import { fetchSalesOrderPdfBlob, useDefaultSalesOrderPrintFormat } from "@/lib/api/print"
import { useAuth } from "@/lib/auth/context"
import { useCartContext } from "@/lib/cart/context"
import { buyAgainMessage, paidLines } from "@/lib/orders/buy-again"
import { repriceLines } from "@/lib/orders/current-price"
import { fetchItemDetail } from "@/lib/orders/fetch-item-detail"
import { getDateRangeError } from "@/lib/orders/date-range"
import { createDebouncer } from "@/lib/orders/debouncer"
import { ibmPlexSans } from "@/lib/fonts/ibm-plex-sans"
import { toLocalISODateDaysAfter } from "@/lib/utils/date"
import "./my-orders.css"

const API_PAGE_SIZE = 100

const IconSearch = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3-3" strokeLinecap="round" />
  </svg>
)

const IconFilter = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
    <path d="M3 5h18l-7 8v6l-4 2v-8z" />
  </svg>
)

const IconPrev = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
    <path d="m14 6-6 6 6 6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

const IconNext = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
    <path d="m10 6 6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

const IconChipX = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
    <path d="M6 6l12 12M18 6 6 18" strokeLinecap="round" />
  </svg>
)

export default function MyOrdersPageInner() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const { user, isAuthenticated } = useAuth()
  const { addItems } = useCartContext()
  const defaultPrintFormat = useDefaultSalesOrderPrintFormat()
  const { data: warehousesData } = useWarehousesByCustomerBranch()
  const resolvedWarehouse = warehousesData?.default_warehouse || user?.defaultWarehouse || ""

  const filters = useMemo(
    () => parseMyOrdersFiltersFromSearchParams(searchParams),
    [searchParams]
  )

  const [searchInput, setSearchInput] = useState(filters.q)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [shut, setShut] = useState<Record<string, boolean>>({})
  const [trackOrder, setTrackOrder] = useState<MyOrder | null>(null)
  const [enriched, setEnriched] = useState<Record<string, MyOrder>>({})
  const [pdfBusyOrder, setPdfBusyOrder] = useState<string | null>(null)
  const [buyAgainState, setBuyAgainState] = useState<Record<string, "busy" | "done">>({})

  const sideRef = useRef<HTMLElement | null>(null)
  const trackTriggerRef = useRef<HTMLButtonElement | null>(null)
  const searchDebounce = useRef<ReturnType<typeof createDebouncer<string>> | null>(null)
  const applySearchRef = useRef<(value: string) => void>(() => {})
  /** Search values we wrote to the URL that have not come back yet. */
  const pushedSearches = useRef<string[]>([])
  if (!searchDebounce.current) {
    searchDebounce.current = createDebouncer<string>((value) => applySearchRef.current(value), 160)
  }
  const placedToastShown = useRef(false)
  const detailsFetched = useRef<Set<string>>(new Set())
  const detailsInflight = useRef<Set<string>>(new Set())

  const dateError = getDateRangeError(filters.from, filters.to)

  // Place-order previously set delivery/transaction_date to tomorrow, which falls
  // outside a “to = today” window — pad the API end date so those SOs still load.
  const apiEndDate = useMemo(
    () => (filters.to ? toLocalISODateDaysAfter(7, filters.to) : filters.to),
    [filters.to]
  )

  // TODO(api): server-side status/total/invoice/q + true paging; list API currently date-only.
  const { data, isLoading, error, mutate } = useSalesPersonOrders({
    enabled: !dateError,
    startDate: filters.from,
    endDate: apiEndDate,
    page: 1,
    pageSize: API_PAGE_SIZE,
  })

  const listOrders = useMemo(() => {
    const rows = (data?.sales_orders ?? []) as Record<string, unknown>[]
    return rows
      .filter((row) => row != null && typeof row === "object")
      .map(adaptSalesOrderListRow)
      .filter((o: MyOrder) => o.orderNo)
  }, [data?.sales_orders])

  const mergedOrders = useMemo(
    () => listOrders.map((o) => enriched[o.orderNo] ?? o),
    [listOrders, enriched]
  )

  const filtered = useMemo(
    () => (dateError ? [] : applyClientMyOrderFilters(mergedOrders, filters)),
    [mergedOrders, filters, dateError]
  )

  const totalPages = Math.max(1, Math.ceil(filtered.length / filters.per))
  const safePage = Math.min(filters.page, totalPages)
  const pageStart = (safePage - 1) * filters.per
  const pageRows = filtered.slice(pageStart, pageStart + filters.per)

  // Only look up images for lines that don't already have one
  const pageItemCodes = useMemo(
    () =>
      pageRows.flatMap((order) =>
        order.items
          .slice(0, 4)
          .filter((item) => item.itemCode && !item.imageUrl)
          .map((item) => item.itemCode)
      ),
    [pageRows]
  )
  const { data: itemImageMap = {} } = useItemImageMap(pageItemCodes)

  const activeSidebar = countActiveSidebarFilters(filters)
  const hasExtraFilters = activeSidebar > 0 || Boolean(filters.q.trim())
  // API empty for the selected window with no extra filters → "No orders yet"
  const accountEmpty =
    !dateError && !isLoading && !error && listOrders.length === 0 && !hasExtraFilters
  const filterEmpty = !accountEmpty && filtered.length === 0

  const pushFilters = useCallback(
    (requested: MyOrdersFilters) => {
      // Text typed but not yet applied travels with any other filter change.
      const pending = searchDebounce.current?.take()
      const next = pending === undefined ? requested : { ...requested, q: pending, page: 1 }
      pushedSearches.current.push(next.q)
      const sp = myOrdersFiltersToQuery(next)
      const q = sp.toString()
      router.replace(q ? `/orders?${q}` : "/orders", { scroll: false })
    },
    [router]
  )

  useEffect(() => {
    // Our own update echoing back must not overwrite what is being typed.
    const echo = pushedSearches.current.indexOf(filters.q)
    if (echo >= 0) {
      pushedSearches.current.splice(0, echo + 1)
      return
    }
    setSearchInput(filters.q)
  }, [filters.q])

  useEffect(() => {
    applySearchRef.current = (value) => pushFilters({ ...filters, q: value, page: 1 })
  }, [filters, pushFilters])

  useEffect(() => () => searchDebounce.current?.cancel(), [])

  useEffect(() => {
    if (placedToastShown.current) return
    if (searchParams.get("placed") !== "1") return
    placedToastShown.current = true
    toast.success("Order placed successfully")
    // List was cached before place — pull the new SO immediately.
    void mutate()
    const next = new URLSearchParams(searchParams.toString())
    next.delete("placed")
    const q = next.toString()
    router.replace(q ? `/orders?${q}` : "/orders", { scroll: false })
  }, [searchParams, router, mutate])

  const pageOrderKey = pageRows.map((o) => o.orderNo).join("|")

  useEffect(() => {
    if (!pageRows.length) return
    const missing = pageRows.filter(
      (o) =>
        !detailsFetched.current.has(o.orderNo) && !detailsInflight.current.has(o.orderNo)
    )
    if (!missing.length) return
    missing.forEach((o) => detailsInflight.current.add(o.orderNo))

    ;(async () => {
      try {
        const details = await Promise.all(missing.map((o) => fetchOrderDetailsOnce(o.orderNo)))
        // Always apply — filter changes must not drop completed detail fetches.
        missing.forEach((o) => detailsFetched.current.add(o.orderNo))
        setEnriched((prev) => {
          const next = { ...prev }
          missing.forEach((base, i) => {
            next[base.orderNo] = adaptOrderDetailsIntoMyOrder(base, details[i])
          })
          return next
        })
      } catch {
        // Leave unmarked so a later filter/page change can retry.
      } finally {
        missing.forEach((o) => detailsInflight.current.delete(o.orderNo))
      }
    })()
  }, [pageOrderKey, pageRows])

  useEffect(() => {
    if (filtered.length > 0 && filters.page > totalPages) {
      pushFilters({ ...filters, page: totalPages })
    }
  }, [filters, totalPages, filtered.length, pushFilters])

  useEffect(() => {
    if (!drawerOpen) return
    const side = sideRef.current
    const closeBtn = side?.querySelector<HTMLElement>(".sx")
    closeBtn?.focus()

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setDrawerOpen(false)
        return
      }
      if (e.key !== "Tab" || !side) return
      const focusable = side.querySelectorAll<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
      )
      if (!focusable.length) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }
    window.addEventListener("keydown", onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => {
      window.removeEventListener("keydown", onKey)
      document.body.style.overflow = prev
    }
  }, [drawerOpen])

  const handleSearchChange = (e: ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value
    setSearchInput(value)
    searchDebounce.current?.call(value)
  }

  const clearSearch = () => {
    searchDebounce.current?.cancel()
    setSearchInput("")
    pushFilters({ ...filters, q: "", page: 1 })
  }

  const clearAllFilters = () => {
    searchDebounce.current?.cancel()
    pushedSearches.current = []
    setSearchInput("")
    // Hard reset to a clean URL so sticky from/to/quick chips cannot linger.
    router.replace("/orders", { scroll: false })
  }

  const handleViewPdf = async (orderNo: string) => {
    if (!user) return
    setPdfBusyOrder(orderNo)
    try {
      const { blob } = await fetchSalesOrderPdfBlob({
        docname: orderNo,
        printFormat: defaultPrintFormat,
      })
      const url = URL.createObjectURL(blob)
      window.open(url, "_blank", "noopener,noreferrer")
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : "Failed to open invoice."
      toast.error(message)
    } finally {
      setPdfBusyOrder(null)
    }
  }

  const handleBuyAgain = async (order: MyOrder) => {
    if (!user) return
    setBuyAgainState((s) => ({ ...s, [order.orderNo]: "busy" }))
    try {
      let working: MyOrder = enriched[order.orderNo] ?? order
      if (!working.items.length) {
        const detail = await fetchOrderDetailsOnce(order.orderNo)
        working = adaptOrderDetailsIntoMyOrder(working, detail)
        detailsFetched.current.add(order.orderNo)
        setEnriched((prev) => ({ ...prev, [order.orderNo]: working }))
      }
      if (!working.items.length) {
        toast.message("No line items to add yet.")
        setBuyAgainState((s) => {
          const next = { ...s }
          delete next[order.orderNo]
          return next
        })
        return
      }
      const warehouse = resolvedWarehouse || user.defaultWarehouse || ""
      const current = await repriceLines(
        paidLines(working.items),
        (item) => ({ code: item.itemCode, qty: item.qty, uom: item.uom }),
        (code) => fetchItemDetail(code, user, warehouse)
      )
      const addedCodes = new Set(current.priced.map(({ line }) => line.itemCode))
      const skippedNames = current.skipped
        .filter((i) => !addedCodes.has(i.itemCode))
        .map((i) => i.name)
      const message = buyAgainMessage(current.priced.length, skippedNames)
      if (!current.priced.length) {
        toast.error(message)
        setBuyAgainState((s) => {
          const next = { ...s }
          delete next[order.orderNo]
          return next
        })
        return
      }
      await addItems(
        current.priced.map(({ line: item, rate, uom }) => ({
          item_code: item.itemCode,
          qty: item.qty,
          rate,
          uom,
          warehouse,
        }))
      )
      if (skippedNames.length) toast.message(message)
      else toast.success(message)
      setBuyAgainState((s) => ({ ...s, [order.orderNo]: "done" }))
      window.setTimeout(() => {
        setBuyAgainState((s) => {
          const next = { ...s }
          delete next[order.orderNo]
          return next
        })
      }, 1800)
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : "Could not add items to cart."
      toast.error(message)
      setBuyAgainState((s) => {
        const next = { ...s }
        delete next[order.orderNo]
        return next
      })
    }
  }

  const chips = useMemo(() => {
    const ch: { key: string; label: string }[] = []
    if (filters.q.trim()) ch.push({ key: "q", label: `Search: ${filters.q.trim()}` })
    if (filters.quick !== "90") ch.push({ key: "date", label: dateChipLabel(filters) })
    filters.statuses.forEach((s) => ch.push({ key: `status:${s}`, label: statusLabel(s) }))
    if (filters.total !== "any") ch.push({ key: "total", label: totalOptionLabel(filters.total) })
    if (filters.inv) ch.push({ key: "inv", label: "Invoice available" })
    return ch
  }, [filters])

  const removeChip = (key: string) => {
    if (key === "all") {
      clearAllFilters()
      return
    }
    if (key === "q") {
      clearSearch()
      return
    }
    if (key === "date") {
      const base = defaultMyOrdersFilters()
      pushFilters({ ...filters, from: base.from, to: base.to, quick: "90", page: 1 })
      return
    }
    if (key === "inv") {
      pushFilters({ ...filters, inv: false, page: 1 })
      return
    }
    if (key === "total") {
      pushFilters({ ...filters, total: "any", page: 1 })
      return
    }
    if (key.startsWith("status:")) {
      const status = key.slice(7)
      pushFilters({
        ...filters,
        statuses: filters.statuses.filter((s) => s !== status),
        page: 1,
      })
    }
  }

  if (!isAuthenticated || !user) {
    return (
      <div
        className={`mx-auto max-w-lg px-4 py-16 text-center ${ibmPlexSans.variable} ${ibmPlexSans.className}`}
      >
        <p className="text-muted-foreground mb-4">Please sign in to view your orders</p>
        <Link className="text-[var(--brand)] font-semibold underline" href="/login">
          Sign in
        </Link>
      </div>
    )
  }

  const bodyClass = ["body", drawerOpen ? "drawer" : "", accountEmpty ? "nodata" : ""]
    .filter(Boolean)
    .join(" ")

  return (
    <>
    <div className={`mo-page-wrap w-full min-w-0 ${ibmPlexSans.variable}`}>
    <div className={`mo mo-page w-full min-w-0 ${ibmPlexSans.className}`}>
        <main>
          <div className={bodyClass}>
            <div className="head">
              <div>
                <h1>My Orders</h1>
                <div className="sub">View your sales orders</div>
              </div>
            </div>

            <div className="split">
              <MyOrdersSidebar
                filters={filters}
                sourceOrders={mergedOrders}
                shut={shut}
                sideRef={sideRef}
                onFiltersChange={pushFilters}
                onClearAll={clearAllFilters}
                onCloseDrawer={() => setDrawerOpen(false)}
                onToggleGroup={(key) => setShut((s) => ({ ...s, [key]: !s[key] }))}
              />
              <div
                className="scrim"
                role="presentation"
                onClick={() => setDrawerOpen(false)}
                onKeyDown={() => undefined}
              />

              <div className="col">
                <div className="tools">
                  <label className="osearch">
                    <IconSearch />
                    <input
                      id="os"
                      type="search"
                      placeholder="Search by item or order #"
                      aria-label="Search orders by item name or order number"
                      autoComplete="off"
                      value={searchInput}
                      onChange={handleSearchChange}
                    />
                    {searchInput ? (
                      <button
                        type="button"
                        className="osx"
                        style={{ display: "grid" }}
                        aria-label="Clear search"
                        onClick={clearSearch}
                      >
                        <IconChipX />
                      </button>
                    ) : null}
                  </label>
                  <button
                    type="button"
                    className="fbtn"
                    onClick={() => setDrawerOpen(true)}
                  >
                    <IconFilter />
                    Filters
                    {activeSidebar > 0 ? <i className="bd">{activeSidebar}</i> : <i className="bd" />}
                  </button>
                </div>

                {chips.length > 0 ? (
                  <div className="chips">
                    {chips.map((c) => (
                      <button key={c.key} type="button" className="chip" onClick={() => removeChip(c.key)}>
                        {c.label}
                        <IconChipX />
                      </button>
                    ))}
                    <button type="button" className="lk" onClick={clearAllFilters}>
                      Clear all
                    </button>
                  </div>
                ) : null}

                {!accountEmpty && filtered.length > 0 ? (
                  <div className="sum" aria-live="polite">
                    <span>
                      <b>{filtered.length}</b> order{filtered.length === 1 ? "" : "s"}
                    </span>
                  </div>
                ) : null}

                {dateError ? (
                  <div className="empty2" role="alert">
                    <h2>{dateError}</h2>
                    <p>Change the dates in the filters to see your orders.</p>
                    <button type="button" className="btn pri" onClick={clearAllFilters}>
                      Reset dates
                    </button>
                  </div>
                ) : error ? (
                  <div className="empty2">
                    <h2>Could not load orders</h2>
                    <p>Something went wrong while fetching your sales orders.</p>
                    <button
                      type="button"
                      className="btn pri"
                      onClick={() => {
                        void mutate()
                      }}
                    >
                      Retry
                    </button>
                  </div>
                ) : isLoading ? (
                  <div className="olist flex flex-col gap-4" aria-busy="true" aria-label="Loading orders">
                    {Array.from({ length: 3 }).map((_, i) => (
                      <Skeleton key={i} className="h-40 w-full" />
                    ))}
                  </div>
                ) : accountEmpty ? (
                  <MyOrdersEmpty variant="account" />
                ) : filterEmpty ? (
                  <MyOrdersEmpty
                    variant="filters"
                    searchQuery={filters.q}
                    onClearFilters={clearAllFilters}
                  />
                ) : (
                  <div className="olist">
                    {pageRows.map((order) => (
                      <MyOrdersCard
                        key={order.orderNo}
                        order={order}
                        currency={user.defaultCurrency}
                        imageByItemCode={itemImageMap}
                        onTrack={(btn) => {
                          trackTriggerRef.current = btn
                          setTrackOrder(order)
                        }}
                        onBuyAgain={() => handleBuyAgain(order)}
                        onViewInvoice={() => handleViewPdf(order.orderNo)}
                        invoiceBusy={pdfBusyOrder === order.orderNo}
                        buyAgainBusy={buyAgainState[order.orderNo] === "busy"}
                        buyAgainDone={buyAgainState[order.orderNo] === "done"}
                      />
                    ))}
                  </div>
                )}

                {filtered.length > 0 ? (
                  <div className="pager">
                    <div className="pi">
                      Showing <b>{pageStart + 1}–{pageStart + pageRows.length}</b> of{" "}
                      <b>{filtered.length}</b> orders
                    </div>
                    <nav className="pn" aria-label="Pagination">
                      <button
                        type="button"
                        className="pb"
                        disabled={safePage <= 1}
                        aria-label="Previous page"
                        onClick={() => {
                          pushFilters({ ...filters, page: safePage - 1 })
                          document.getElementById("os")?.scrollIntoView({ block: "start" })
                        }}
                      >
                        <IconPrev />
                      </button>
                      {pages(safePage, totalPages).map((p, i) =>
                        p === "…" ? (
                          <span key={`e-${i}`} className="pe">
                            …
                          </span>
                        ) : (
                          <button
                            key={p}
                            type="button"
                            className={`pb${p === safePage ? " on" : ""}`}
                            aria-current={p === safePage ? "page" : undefined}
                            onClick={() => {
                              pushFilters({ ...filters, page: p })
                              document.getElementById("os")?.scrollIntoView({ block: "start" })
                            }}
                          >
                            {p}
                          </button>
                        )
                      )}
                      <button
                        type="button"
                        className="pb"
                        disabled={safePage >= totalPages}
                        aria-label="Next page"
                        onClick={() => {
                          pushFilters({ ...filters, page: safePage + 1 })
                          document.getElementById("os")?.scrollIntoView({ block: "start" })
                        }}
                      >
                        <IconNext />
                      </button>
                    </nav>
                    <label className="pp">
                      Orders per page
                      <select
                        id="per"
                        value={filters.per}
                        onChange={(e) => {
                          const per = Number(e.target.value) as MyOrdersFilters["per"]
                          if (per !== 5 && per !== 10 && per !== 20) return
                          pushFilters({ ...filters, per, page: 1 })
                        }}
                      >
                        {[5, 10, 20].map((n) => (
                          <option key={n} value={n}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </main>
    </div>
    </div>

    <MyOrdersTrackDialog
      order={trackOrder}
      open={trackOrder != null}
      onClose={() => {
        setTrackOrder(null)
        window.setTimeout(() => trackTriggerRef.current?.focus(), 0)
      }}
    />
    </>
  )
}