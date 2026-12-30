"use client"

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type MouseEvent,
} from "react"
import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import { toast } from "sonner"
import { MyOrdersTrackDialog } from "@/components/orders/my-orders-track-dialog"
import { adaptOrderDetails } from "@/features/orders/order-details-adapter"
import type { OrderDetailsItem, OrderDetailsView } from "@/features/orders/order-details-types"
import {
  formatOrderDateLong,
  getOrderDetailsHeadline,
  hasInvoiceStatus,
  trackReached,
} from "@/features/orders/my-orders-status"
import { TRACK_STEPS } from "@/features/orders/my-orders-types"
import type { MyOrder } from "@/features/orders/my-orders-types"
import { getApiBaseUrl } from "@/lib/api/client"
import { useItemImageMap, useOrderDetails, useWarehousesByCustomerBranch } from "@/lib/api/hooks"
import {
  fetchSalesInvoicePdfBlob,
  fetchSalesOrderPdfBlob,
  useDefaultSalesInvoicePrintFormat,
  useDefaultSalesOrderPrintFormat,
} from "@/lib/api/print"
import { useAuth } from "@/lib/auth/context"
import { useCartContext } from "@/lib/cart/context"
import { buyAgainMessage, paidLines } from "@/lib/orders/buy-again"
import { repriceLines } from "@/lib/orders/current-price"
import { fetchItemDetail } from "@/lib/orders/fetch-item-detail"
import { ibmPlexSans } from "@/lib/fonts/ibm-plex-sans"
import { formatDate } from "@/lib/utils/date"
import { formatPrice } from "@/lib/utils/currency"
import { ProductImagePlaceholder } from "@/components/product-image-placeholder"
import { NotFoundView } from "@/app/not-found-view"
import { getDisplayImageUrl, resolveLineItemImage } from "@/lib/utils/image-url"
import "../my-orders.css"
import "./order-details.css"

const IconBack = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
    <path d="M19 12H5M11 6l-6 6 6 6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

const IconEye = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
    <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
)

const IconSearch = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" strokeLinecap="round" />
  </svg>
)

const IconX = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
    <path d="M6 6l12 12M18 6 6 18" strokeLinecap="round" />
  </svg>
)

const IconTick = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
    <path d="M5 12l5 5L20 7" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

const IconTruck = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
    <path d="M1 3h15v13H1zM16 8h4l3 4v4h-7V8z" strokeLinejoin="round" />
    <circle cx="5.5" cy="18.5" r="1.5" />
    <circle cx="18.5" cy="18.5" r="1.5" />
  </svg>
)

const IconBag = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
    <path d="M6 7h12l1 14H5zM9 7a3 3 0 0 1 6 0" strokeLinejoin="round" />
  </svg>
)

const IconReturn = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
    <path d="M9 14L4 9l5-5" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M4 9h10a6 6 0 0 1 0 12h-3" strokeLinecap="round" />
  </svg>
)

const IconGift = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
    <path d="M20 12v9H4v-9M2 7h20v5H2zM12 22V7M12 7H7.5a2.5 2.5 0 1 1 0-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 1 0 0-5C13 2 12 7 12 7z" strokeLinejoin="round" />
  </svg>
)

const StatusIcon = ({ status }: { status: OrderDetailsView["status"] }) => {
  switch (status) {
    case "Reviewing":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" strokeLinecap="round" />
        </svg>
      )
    case "Order Confirmed":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
          <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )
    case "Invoiced":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6" strokeLinejoin="round" />
        </svg>
      )
    case "Ready to Pick Up":
      return <IconBag />
    default:
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <path d="M21 8l-9-5-9 5v8l9 5 9-5zM3.3 7.5L12 12.5l8.7-5M12 12.5V21" strokeLinejoin="round" />
        </svg>
      )
  }
}

const gstLineLabel = (item: OrderDetailsItem): string => {
  if (item.gstFree) return "GST-free"
  if (item.gstRate != null) return `GST ${item.gstRate}%`
  // TODO(api): line GST rate missing
  return "GST"
}

const matchesSearch = (name: string, query: string): boolean => {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return true
  const hay = name.toLowerCase()
  return words.every((w) => hay.includes(w))
}

const OrderStatusTracker = ({ order }: { order: OrderDetailsView }) => {
  const reached = trackReached(order.status)
  const lastCompletedIndex = reached - 1

  const stepDate = (index: number): string => {
    if (index !== lastCompletedIndex) return ""
    if (index <= 1) return formatOrderDateLong(order.placedDate)
    if (index === 2) {
      // Dispatched — prefer expected/delivered minus a day when available, else expected
      if (order.deliveredOrExpectedDate) return formatOrderDateLong(order.deliveredOrExpectedDate)
      return ""
    }
    return formatOrderDateLong(order.deliveredOrExpectedDate)
  }

  const ariaLabel = (() => {
    if (reached >= TRACK_STEPS.length) {
      return `Step ${TRACK_STEPS.length} of ${TRACK_STEPS.length}: ${TRACK_STEPS[TRACK_STEPS.length - 1]}, completed`
    }
    const current = TRACK_STEPS[Math.min(reached, TRACK_STEPS.length - 1)]
    return `Step ${reached} of ${TRACK_STEPS.length}: ${TRACK_STEPS[lastCompletedIndex] ?? TRACK_STEPS[0]}, completed. Next: ${current}`
  })()

  return (
    <div className="trk" role="img" aria-label={ariaLabel}>
      {TRACK_STEPS.map((label, i) => {
        const done = i < reached
        const cur = i === reached
        return (
          <div
            key={label}
            className={`stp${done ? " done" : ""}${cur ? " cur" : ""}`}
            data-i={i}
          >
            <div className="dot">
              <b>{i + 1}</b>
              <IconTick />
            </div>
            <div>
              <div className="lb">{label}</div>
              <div className="dt">{stepDate(i)}</div>
            </div>
          </div>
        )
      })}
    </div>
  )
}

export default function OrderDetailsPageInner() {
  const params = useParams()
  const router = useRouter()
  const id = typeof params?.id === "string" ? decodeURIComponent(params.id) : null
  const { user, isAuthenticated, isLoading: authLoading } = useAuth()
  const { addItems } = useCartContext()
  const { data: warehousesData } = useWarehousesByCustomerBranch()
  const resolvedWarehouse = warehousesData?.default_warehouse || user?.defaultWarehouse || ""
  const defaultSoPrint = useDefaultSalesOrderPrintFormat()
  const defaultSiPrint = useDefaultSalesInvoicePrintFormat()

  const { data: raw, isLoading, error, mutate } = useOrderDetails(id)
  const order = useMemo(
    () =>
      adaptOrderDetails(raw, {
        fallbackOrderId: id ?? undefined,
        fallbackWarehouse: resolvedWarehouse || user?.defaultWarehouse || null,
      }),
    [raw, id, resolvedWarehouse, user?.defaultWarehouse]
  )

  // Only look up images for lines that don't already have one
  const itemCodes = useMemo(
    () =>
      order?.items
        .filter((i) => i.productId && !i.imageUrl)
        .map((i) => i.productId) ?? [],
    [order]
  )
  const { data: itemImageMap = {} } = useItemImageMap(itemCodes)

  const [search, setSearch] = useState("")
  const [trackOpen, setTrackOpen] = useState(false)
  const [buyAgainState, setBuyAgainState] = useState<"idle" | "busy" | "done">("idle")
  const [invoiceBusy, setInvoiceBusy] = useState(false)
  const trackTriggerRef = useRef<HTMLButtonElement>(null)

  const currency = order?.currency ?? user?.defaultCurrency ?? "AUD"
  const headline = order
    ? getOrderDetailsHeadline({
        status: order.status,
        deliveredOrExpectedDate: order.deliveredOrExpectedDate,
      })
    : null
  const showInvoice = order ? hasInvoiceStatus(order.status) || Boolean(order.invoiceId) : false
  const isDelivered = order?.status === "Delivered"

  const filteredItems = useMemo(() => {
    if (!order) return []
    return order.items.filter((item) => matchesSearch(item.name, search))
  }, [order, search])

  const totalUnits = useMemo(
    () => (order ? order.items.reduce((s, i) => s + i.qty, 0) : 0),
    [order]
  )

  const trackOrderAsMyOrder = useMemo((): MyOrder | null => {
    if (!order) return null
    return {
      orderNo: order.orderNo,
      placedDate: order.placedDate,
      expectedOrDeliveredDate: order.deliveredOrExpectedDate,
      status: order.status,
      total: order.grandTotal,
      shipToName: order.shipToAddress,
      items: order.items.map((i) => ({
        itemCode: i.productId,
        name: i.name,
        imageUrl: i.imageUrl,
        qty: i.qty,
        uom: i.unit,
        rate: i.unitPrice,
      })),
      hasInvoice: showInvoice,
      currency,
    }
  }, [order, showInvoice, currency])

  const handleBack = () => {
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back()
      return
    }
    router.push("/orders")
  }

  const handleBackKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault()
      handleBack()
    }
  }

  const handleClearSearch = () => {
    setSearch("")
  }

  const handleSearchChange = (e: ChangeEvent<HTMLInputElement>) => {
    setSearch(e.target.value)
  }

  const handleViewInvoice = useCallback(
    async (e?: MouseEvent<HTMLAnchorElement>) => {
      e?.preventDefault()
      if (!order || !user) return
      setInvoiceBusy(true)
      try {
        const blob = order.invoiceId
          ? (
              await fetchSalesInvoicePdfBlob({
                docname: order.invoiceId,
                printFormat: defaultSiPrint,
              })
            ).blob
          : (
              await fetchSalesOrderPdfBlob({
                docname: order.orderNo,
                printFormat: defaultSoPrint,
              })
            ).blob
        const url = URL.createObjectURL(blob)
        window.open(url, "_blank", "noopener,noreferrer")
        window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : "Failed to open invoice."
        toast.error(message)
      } finally {
        setInvoiceBusy(false)
      }
    },
    [order, user, defaultSiPrint, defaultSoPrint]
  )

  const handleBuyAgain = async () => {
    if (!order || !user || buyAgainState === "busy") return
    if (!order.items.length) {
      toast.message("No line items to add yet.")
      return
    }
    setBuyAgainState("busy")
    try {
      const warehouse = resolvedWarehouse || user.defaultWarehouse || ""
      const current = await repriceLines(
        paidLines(order.items),
        (item) => ({ code: item.productId, qty: item.qty, uom: item.unit }),
        (code) => fetchItemDetail(code, user, warehouse)
      )
      const addedCodes = new Set(current.priced.map(({ line }) => line.productId))
      const skippedNames = current.skipped
        .filter((i) => !addedCodes.has(i.productId))
        .map((i) => i.name)
      const message = buyAgainMessage(current.priced.length, skippedNames)
      if (!current.priced.length) {
        toast.error(message)
        setBuyAgainState("idle")
        return
      }
      await addItems(
        current.priced.map(({ line: item, rate, uom }) => ({
          item_code: item.productId,
          qty: item.qty,
          rate,
          uom,
          warehouse,
        }))
      )
      if (skippedNames.length) toast.message(message)
      else toast.success(message)
      setBuyAgainState("done")
      window.setTimeout(() => setBuyAgainState("idle"), 1800)
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Could not add items to cart."
      toast.error(message)
      setBuyAgainState("idle")
    }
  }

  const handleOpenTrack = () => {
    setTrackOpen(true)
  }

  const handleCloseTrack = () => {
    setTrackOpen(false)
    window.setTimeout(() => trackTriggerRef.current?.focus(), 0)
  }

  useEffect(() => {
    if (order?.orderNo) {
      document.title = `Order ${order.orderNo}`
    }
  }, [order?.orderNo])

  if (authLoading) {
    return (
      <div className={`od-page-wrap ${ibmPlexSans.variable}`}>
        <div className={`od od-page ${ibmPlexSans.className}`}>
          <div className="body">
            <div className="layout">
              <div>
                <div className="sk" style={{ minHeight: 48, marginBottom: 18 }} />
                <div className="sk" />
                <div className="sk" style={{ marginTop: 18, minHeight: 280 }} />
              </div>
              <div className="rc">
                <div className="sk sm" />
                <div className="sk sm" />
              </div>
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (!isAuthenticated || !user) {
    return (
      <div className={`od-page-wrap ${ibmPlexSans.variable}`}>
        <div className={`od od-page ${ibmPlexSans.className}`}>
          <div className="body">
            <div className="nfbox">
              <p>Please sign in to view this order.</p>
              <Link
                href="/login"
                className="trkm"
                style={{ display: "inline-flex", margin: "0 auto", width: "auto", padding: "0 22px" }}
              >
                Sign in
              </Link>
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (!id) {
    return <NotFoundView />
  }

  if (error) {
    return (
      <div className={`od-page-wrap ${ibmPlexSans.variable}`}>
        <div className="od od-page">
          <div className="body">
            <div className="errbox">
              <p>Failed to load order. Please try again.</p>
              <button
                type="button"
                className="trkm"
                style={{ display: "inline-flex", margin: "0 auto", width: "auto", padding: "0 22px" }}
                onClick={() => void mutate()}
              >
                Retry
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (isLoading) {
    return (
      <div className={`od-page-wrap ${ibmPlexSans.variable}`}>
        <div className="od od-page">
          <div className="body">
            <div className="layout">
              <div>
                <div className="sk" style={{ minHeight: 48, marginBottom: 18 }} />
                <div className="sk" />
                <div className="sk" style={{ marginTop: 18, minHeight: 280 }} />
              </div>
              <div className="rc">
                <div className="sk sm" />
                <div className="sk sm" />
              </div>
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (!order) {
    return <NotFoundView />
  }

  return (
    <div className={`od-page-wrap ${ibmPlexSans.variable}`}>
      <div className={`od od-page ${ibmPlexSans.className}`}>
        <div className="body">
          <button
            type="button"
            className="back"
            onClick={handleBack}
            onKeyDown={handleBackKeyDown}
            aria-label="Back to Orders"
          >
            <IconBack />
            Back to Orders
          </button>

          <div className="odh">
            <div>
              <h1>Order Details</h1>
              <div className="odm">
                <span>
                  Order placed <b>{formatDate(order.placedDate)}</b>
                </span>
                <span>
                  Order # <b>{order.orderNo}</b>
                </span>
              </div>
            </div>
            {showInvoice ? (
              <a
                className="vinv"
                href={order.invoiceUrl ?? `#invoice-${order.orderNo}`}
                target="_blank"
                rel="noopener"
                onClick={(e) => void handleViewInvoice(e)}
                aria-label="View invoice"
                aria-busy={invoiceBusy}
              >
                <IconEye />
                {invoiceBusy ? "Opening…" : "View invoice"}
              </a>
            ) : null}
          </div>

          <div className="layout">
            <div>
              <section className="odc" aria-label="Order status and delivery information">
                <div className="ost2">
                  <h2>Order status</h2>
                  <OrderStatusTracker order={order} />
                </div>
                <button
                  ref={trackTriggerRef}
                  type="button"
                  className="trkm"
                  onClick={handleOpenTrack}
                  aria-label="Track order"
                >
                  <IconTruck />
                  Track order
                </button>
                <div className="odinfo">
                  <div>
                    <h4>Ship to</h4>
                    <p>{order.shipToAddress}</p>
                  </div>
                  <div>
                    <h4>Warehouse</h4>
                    <p>{order.warehouseName}</p>
                  </div>
                  <div>
                    <h4>Tax information</h4>
                    <p className="odtax">
                      <span>{order.taxInfo.primary}</span>
                      {order.taxInfo.secondary ? (
                        <span className="mu"> · {order.taxInfo.secondary}</span>
                      ) : null}
                    </p>
                  </div>
                </div>
              </section>

              <section className="odc" aria-label="Status and items">
                <div className="pkh" data-st={order.status}>
                  <div className="pic" aria-hidden>
                    <StatusIcon status={order.status} />
                  </div>
                  <div>
                    <h3>{headline?.title}</h3>
                    <p>{headline?.sub}</p>
                  </div>
                </div>

                <div className="ith">
                  <h4>
                    <span>{isDelivered ? "Items delivered" : "Order items"}</span>
                    <em aria-label={`${filteredItems.length} items`}>{filteredItems.length}</em>
                  </h4>
                  <label className="isr">
                    <IconSearch />
                    <input
                      type="search"
                      value={search}
                      onChange={handleSearchChange}
                      placeholder="Search items in this order"
                      aria-label="Search items in this order"
                      autoComplete="off"
                    />
                    <button
                      type="button"
                      className={search ? "show" : undefined}
                      onClick={handleClearSearch}
                      aria-label="Clear search"
                      tabIndex={search ? 0 : -1}
                      aria-hidden={!search}
                    >
                      <IconX />
                    </button>
                  </label>
                </div>

                <div className="ilist">
                  {filteredItems.length === 0 ? (
                    <div className="noit">
                      {search.trim()
                        ? "No items match your search."
                        : "No items in this order."}
                    </div>
                  ) : (
                    filteredItems.map((item) => {
                      const resolved = resolveLineItemImage(
                        {
                          item_code: item.productId,
                          image: item.imageUrl,
                          image_url: item.imageUrl,
                        },
                        itemImageMap
                      )
                      const src = getDisplayImageUrl(resolved, getApiBaseUrl())
                      const href = `/products/${encodeURIComponent(item.productId)}`
                      return (
                        <div className="li" key={`${item.productId}-${item.name}`} data-n={item.name.toLowerCase()}>
                          <div className="row">
                            <Link className="th" href={href} aria-label={`Open ${item.name}`}>
                              {src ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={src}
                                  alt=""
                                  onError={(event) => {
                                    const img = event.currentTarget
                                    if (img.src.includes("no-image.svg")) return
                                    img.src = "/no-image.svg"
                                  }}
                                />
                              ) : (
                                <ProductImagePlaceholder />
                              )}
                            </Link>
                            <div className="ti">
                              <Link className="nm2" href={href}>
                                {item.name}
                              </Link>
                              <div className="q">
                                Qty: {item.qty} · {item.unit} · {gstLineLabel(item)}
                              </div>
                              {item.scheme ? (
                                <div className="sch">
                                  <span className="fl2">{item.scheme.flagLabel}</span>
                                  <span>
                                    Scheme applied · {item.scheme.freeUnitsIncluded} free unit
                                    {item.scheme.freeUnitsIncluded === 1 ? "" : "s"} included
                                  </span>
                                </div>
                              ) : null}
                            </div>
                            <div className="pr">
                              <b>{formatPrice(item.lineAmount, currency)}</b>
                              <small>@ {formatPrice(item.unitPrice, currency)}</small>
                            </div>
                          </div>
                          {item.offeredItem ? (
                            <div className="ofr">
                              <IconGift />
                              <span>
                                <b>Offered item:</b> {item.offeredItem.name}
                              </span>
                              <em>
                                {item.offeredItem.qty} × Free
                              </em>
                            </div>
                          ) : null}
                        </div>
                      )
                    })
                  )}
                </div>

                <div className="pkf">
                  {order.items.length} item{order.items.length === 1 ? "" : "s"} · {totalUnits} units
                </div>
              </section>
            </div>

            <aside className="rc">
              <section className="odc sumc" aria-label="Order summary">
                <div className="sumh">
                  <h2>Summary</h2>
                </div>
                <div className="sumb">
                  <div className="ln">
                    <span>Item(s) subtotal</span>
                    <span>{formatPrice(order.itemSubtotal, currency)}</span>
                  </div>
                  <div className="ln dc">
                    <span>Discount</span>
                    <span>-{formatPrice(order.discountTotal, currency)}</span>
                  </div>
                  <div className="ln">
                    <span>GST</span>
                    <span>{formatPrice(order.gstTotal, currency)}</span>
                  </div>
                  <div className="gt">
                    <span>Grand Total</span>
                    <b>{formatPrice(order.grandTotal, currency)}</b>
                  </div>
                  <div className="note">Grand total includes GST</div>
                </div>
                <div className="actc" aria-label="Order actions">
                  <button
                    type="button"
                    className={`btn pri${buyAgainState === "done" ? " done" : ""}`}
                    onClick={() => void handleBuyAgain()}
                    disabled={buyAgainState === "busy"}
                    aria-live="polite"
                  >
                    {buyAgainState === "done" ? (
                      <>
                        <IconTick />
                        Added to cart
                      </>
                    ) : (
                      <>
                        <IconBag />
                        Buy it again
                      </>
                    )}
                  </button>
                  {isDelivered ? (
                    <Link
                      className="btn"
                      href={`/return-requests?order=${encodeURIComponent(order.orderNo)}`}
                    >
                      <IconReturn />
                      Return items
                    </Link>
                  ) : null}
                </div>
              </section>
            </aside>
          </div>
        </div>
      </div>

      <MyOrdersTrackDialog
        order={trackOrderAsMyOrder}
        open={trackOpen}
        onClose={handleCloseTrack}
      />

      {/* Visually hidden live region for screen readers (sonner also announces) */}
      <div className="sr-only" aria-live="polite">
        {buyAgainState === "done" && order
          ? `${order.items.length} item${order.items.length === 1 ? "" : "s"} added to cart`
          : ""}
      </div>
    </div>
  )
}
