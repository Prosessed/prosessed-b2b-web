"use client"

// import { scrollPageTo } from "@/components/smooth-scroll"
import { WishlistSection } from "@/components/wishlist/wishlist-section"
import { useAccountStatus, resolveCreditWidgetState } from "@/lib/api/account-status"
import { getApiBaseUrl } from "@/lib/api/client"
import {
  fetchOrderDetailsOnce,
  useAllInvoices,
  useCustomerDetails,
  useItemImageMap,
  useMostBoughtItems,
  useReturnRequests,
  useSalesPersonOrders,
  useWarehousesByCustomerBranch,
} from "@/lib/api/hooks"
import { useAddToCartAnimation } from "@/hooks/use-add-to-cart-animation"
import { useAuth } from "@/lib/auth/context"
import { useCartContext } from "@/lib/cart/context"
import { findCartLineByItemCode } from "@/lib/cart/utils"
import { resolveOrderAgainRow } from "@/lib/cart/rules"
import { adaptSalesOrderListRow } from "@/features/orders/my-orders-adapter"
import { formatOrderDateShort } from "@/features/orders/my-orders-status"
import { formatPrice } from "@/lib/utils/currency"
import { formatDate, parseDisplayDate, toLocalISODate, toLocalISODateDaysAfter, toLocalISODateDaysAgo } from "@/lib/utils/date"
import { toPlainText } from "@/lib/utils/html"
import { collectProductImageUrls, NO_IMAGE_SRC } from "@/lib/utils/image-url"
import { ArrowRight, ChevronLeft, ChevronRight, LogOut } from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from "react"
import { toast } from "sonner"
import "./profile.css"

type CustomerRecord = Record<string, unknown>

const SCROLL_EDGE_TOLERANCE_PX = 2

const asRecord = (value: unknown): CustomerRecord | null =>
  value && typeof value === "object" ? (value as CustomerRecord) : null

const asText = (value: unknown): string => {
  if (typeof value === "string") return value.trim()
  if (typeof value === "number" && Number.isFinite(value)) return String(value)
  return ""
}

const asNumber = (value: unknown): number | null => {
  if (typeof value === "number" && Number.isFinite(value)) return value
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

const positiveNumber = (value: unknown): number | null => {
  const parsed = asNumber(value)
  return parsed != null && parsed > 0 ? parsed : null
}

const formatQty = (value: number): string =>
  Number.isInteger(value) ? String(value) : String(value)

const formatScaleAmount = (amount: number, currencyCode: string): string => {
  const formatted = formatPrice(amount, currencyCode)
  return Number.isInteger(amount) ? formatted.replace(/\.00$/, "") : formatted
}

const initialsFrom = (value: string): string => {
  const parts = value.split(/\s+/).filter(Boolean)
  if (!parts.length) return "?"
  return parts
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase()
}

const monthYear = (value: string): string | null => {
  const date = parseDisplayDate(toIsoDate(value))
  if (!date) return null
  return date.toLocaleDateString("en-GB", { month: "long", year: "numeric" })
}

const displayPlace = (value: string): string => {
  if (!value || value !== value.toLowerCase()) return value
  return value.replace(/\b[a-z]/g, (letter) => letter.toUpperCase())
}

const mostBoughtRows = (payload: unknown): CustomerRecord[] => {
  const root = asRecord(payload)
  const message = asRecord(root?.message)
  const candidates = [message?.items, message?.data, root?.items, root?.data, payload]
  for (const candidate of candidates) {
    if (Array.isArray(candidate)) return candidate.filter((row) => asRecord(row)) as CustomerRecord[]
  }
  return []
}

const rowImageSources = (
  row: CustomerRecord,
  fallback?: string | string[] | null
): string[] =>
  collectProductImageUrls(
    [row.image, row.item_image, row.website_image, row.thumbnail, row.image_url, fallback],
    getApiBaseUrl()
  )

const itemPack = (row: CustomerRecord): string =>
  asText(row.pack_size) ||
  asText(row.custom_pack_size) ||
  asText(row.custom_pack) ||
  asText(row.packing)

const lastBoughtDate = (row: CustomerRecord): string =>
  asText(row.last_purchase_date) ||
  asText(row.last_ordered_on) ||
  asText(row.last_order_date) ||
  asText(row.last_bought) ||
  asText(row.transaction_date)

const lastFiveHistory = (row: CustomerRecord): string | null => {
  const source =
    row.last_5_transaction_quantities ??
    row.last_5 ??
    row.last_five ??
    row.recent_qty ??
    row.last_quantities
  if (!Array.isArray(source) || source.length === 0) return null
  const values = source
    .map((value) => asNumber(value))
    .filter((value): value is number => value != null)
  if (!values.length) return null
  return values.map(formatQty).join(" · ")
}

const orderDetailItemCodes = (detail: unknown): string[] => {
  const row = asRecord(detail)
  const raw = Array.isArray(row?.order_items)
    ? row.order_items
    : Array.isArray(row?.items)
      ? row.items
      : []
  return raw
    .map((item) => asText(asRecord(item)?.item_code))
    .filter(Boolean)
}

const orderDetailDate = (detail: unknown, fallback: string): string => {
  const row = asRecord(detail)
  return toIsoDate(asText(row?.order_date) || asText(row?.transaction_date) || fallback)
}

const isOpenReturn = (request: CustomerRecord): boolean | null => {
  const status = (
    asText(request.status) ||
    asText(request.workflow_state) ||
    asText(request.return_status)
  ).toLowerCase()
  if (!status) return null
  if (/(complete|closed|cancel|rejected|credit)/.test(status)) return false
  return true
}

const toIsoDate = (value: string): string => {
  const trimmed = value.trim()
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10)
  const dmy = trimmed.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/)
  if (dmy) {
    const [, day, month, year] = dmy
    return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`
  }
  const date = parseDisplayDate(trimmed)
  return date ? toLocalISODate(date) : ""
}

function DetailCell({
  label,
  value,
  className,
}: {
  label: string
  value: string
  className?: string
}) {
  if (!value) return null
  return (
    <div className={className}>
      <div className="pf-label">{label}</div>
      <div className="pf-value">{value}</div>
    </div>
  )
}

function ProfileProductImage({
  href,
  sources,
  name,
}: {
  href: string
  sources: string[]
  name: string
}) {
  const [index, setIndex] = useState(0)
  const sourceKey = sources.join("|")
  const src = sources[index] ?? ""
  const imageSrc = src || NO_IMAGE_SRC

  useEffect(() => {
    setIndex(0)
  }, [sourceKey])

  const handleImageError = () => {
    if (!src) return
    setIndex((current) => current + 1)
  }

  return (
    <Link href={href} className="pf-photo" aria-label={name}>
      <img
        src={imageSrc}
        alt={src ? "" : "No image available"}
        onError={handleImageError}
      />
    </Link>
  )
}

function ProductRail({
  label,
  children,
}: {
  label: string
  children: ReactNode
}) {
  const trackRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef({ active: false, startX: 0, startScroll: 0, moved: false })
  const [canScrollPrev, setCanScrollPrev] = useState(false)
  const [canScrollNext, setCanScrollNext] = useState(false)

  const updateScrollState = useCallback(() => {
    const track = trackRef.current
    if (!track) {
      setCanScrollPrev(false)
      setCanScrollNext(false)
      return
    }
    setCanScrollPrev(track.scrollLeft > SCROLL_EDGE_TOLERANCE_PX)
    setCanScrollNext(track.scrollLeft + track.clientWidth < track.scrollWidth - SCROLL_EDGE_TOLERANCE_PX)
  }, [])

  useEffect(() => {
    const track = trackRef.current
    if (!track) return
    updateScrollState()
    const resizeObserver = new ResizeObserver(updateScrollState)
    resizeObserver.observe(track)
    return () => resizeObserver.disconnect()
  }, [updateScrollState])

  const handleScrollBy = (direction: 1 | -1) => {
    const track = trackRef.current
    if (!track) return
    track.scrollBy({ left: direction * track.clientWidth * 0.9, behavior: "smooth" })
  }

  const handleTrackKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowRight") {
      event.preventDefault()
      handleScrollBy(1)
    }
    if (event.key === "ArrowLeft") {
      event.preventDefault()
      handleScrollBy(-1)
    }
  }

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const track = trackRef.current
    if (!track || event.button !== 0) return
    const target = event.target
    if (target instanceof Element && target.closest("button, a, input, textarea, select")) return
    dragRef.current = {
      active: true,
      startX: event.clientX,
      startScroll: track.scrollLeft,
      moved: false,
    }
  }

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const track = trackRef.current
    const drag = dragRef.current
    if (!track || !drag.active) return
    const delta = event.clientX - drag.startX
    if (!drag.moved && Math.abs(delta) > 6) {
      drag.moved = true
      track.setPointerCapture(event.pointerId)
    }
    if (!drag.moved) return
    track.scrollLeft = drag.startScroll - delta
  }

  const handlePointerUp = () => {
    dragRef.current.active = false
  }

  const handleClickCapture = (event: MouseEvent<HTMLDivElement>) => {
    if (!dragRef.current.moved) return
    event.preventDefault()
    event.stopPropagation()
    dragRef.current.moved = false
  }

  return (
    <div className="pf-rail">
      <button
        type="button"
        className="pf-arrow pf-arrow-prev"
        aria-label={`Previous ${label}`}
        disabled={!canScrollPrev}
        onClick={() => handleScrollBy(-1)}
      >
        <ChevronLeft size={20} aria-hidden="true" />
      </button>
      <div
        ref={trackRef}
        className="pf-scroll"
        tabIndex={0}
        role="region"
        aria-label={label}
        onScroll={updateScrollState}
        onKeyDown={handleTrackKeyDown}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onClickCapture={handleClickCapture}
      >
        {children}
      </div>
      <button
        type="button"
        className="pf-arrow pf-arrow-next"
        aria-label={`Next ${label}`}
        disabled={!canScrollNext}
        onClick={() => handleScrollBy(1)}
      >
        <ChevronRight size={20} aria-hidden="true" />
      </button>
    </div>
  )
}

function ProfileShimmer() {
  return (
    <div className="pf" aria-busy="true" aria-live="polite" aria-label="Loading profile">
      <div className="pf-hero">
        <div className="pf-wrap pf-hero-grid">
          <div className="pf-shimmer pf-shimmer-avatar" />
          <div className="pf-shimmer-stack">
            <div className="pf-shimmer pf-shimmer-title" />
            <div className="pf-shimmer pf-shimmer-line" />
          </div>
          <div className="pf-shimmer pf-shimmer-btn" />
          <div className="pf-shimmer pf-shimmer-btn" />
        </div>
      </div>
      <div className="pf-band">
        <div className="pf-wrap">
          <div className="pf-shimmer pf-shimmer-heading" />
          <div className="pf-shimmer pf-shimmer-panel" />
        </div>
      </div>
      <div className="pf-band pf-band-alt">
        <div className="pf-wrap">
          <div className="pf-shimmer pf-shimmer-heading" />
          <div className="pf-shimmer pf-shimmer-panel" />
        </div>
      </div>
    </div>
  )
}

export default function AccountPage() {
  const { user, isAuthenticated, isLoading, logout } = useAuth()
  const { data: customerDetails, isLoading: customerLoading } = useCustomerDetails(user?.customerId ?? null)
  const { data: accountStatus, isLoading: creditLoading } = useAccountStatus()
  const { data: mostBought, isLoading: boughtLoading } = useMostBoughtItems(
    user ? { page: 1, page_size: 12, time_frame: "6 months", min_purchase_count: 1 } : undefined
  )
  const orderFrom = toLocalISODateDaysAgo(365)
  const orderTo = toLocalISODateDaysAfter(7, toLocalISODate())
  const { data: ordersData, isLoading: ordersLoading } = useSalesPersonOrders({
    page: 1,
    pageSize: 100,
    startDate: orderFrom,
    endDate: orderTo,
  })
  const { data: returnsData, isLoading: returnsLoading } = useReturnRequests({
    page: 1,
    pageSize: 100,
    customerId: user?.customerId ?? null,
  })
  const { data: invoicesData, isLoading: invoicesLoading } = useAllInvoices({
    page: 1,
    pageSize: 100,
    customerId: user?.customerId ?? null,
  })
  const { data: warehousesData } = useWarehousesByCustomerBranch()
  const resolvedWarehouse = warehousesData?.default_warehouse || user?.defaultWarehouse || ""
  const { cart, addItem, updateItem, removeItem } = useCartContext()
  const { playAddToCartAnimation } = useAddToCartAnimation()
  const router = useRouter()
  const [busyCode, setBusyCode] = useState<string | null>(null)
  const [orderLastBought, setOrderLastBought] = useState<Record<string, string>>({})

  useEffect(() => {
    if (isLoading) return
    if (!isAuthenticated || !user) router.push("/login")
  }, [isLoading, isAuthenticated, user, router])

  const customer = asRecord(customerDetails)
  const buyAgainItems = useMemo(() => {
    const fromHistory = mostBoughtRows(mostBought)
    const source = fromHistory.length
      ? fromHistory
      : Array.isArray(customer?.top_selling_items)
        ? (customer.top_selling_items as CustomerRecord[])
        : []
    const seen = new Set<string>()
    const rows: CustomerRecord[] = []
    for (const row of source) {
      const code = asText(row.item_code) || asText(row.name)
      if (!code || seen.has(code.toLowerCase())) continue
      seen.add(code.toLowerCase())
      rows.push(row)
      if (rows.length === 12) break
    }
    return rows
  }, [mostBought, customer])

  const buyAgainCodes = useMemo(
    () =>
      buyAgainItems
        .map((row) => asText(row.item_code) || asText(row.name))
        .filter(Boolean),
    [buyAgainItems]
  )
  const { data: itemImageMap } = useItemImageMap(buyAgainCodes)

  useEffect(() => {
    const wanted = new Set(buyAgainCodes.map((code) => code.toLowerCase()))
    setOrderLastBought({})
    if (!wanted.size) return

    const orders = ((ordersData?.sales_orders ?? []) as unknown[])
      .map((row) => {
        const record = asRecord(row)
        if (!record) return null
        const adapted = adaptSalesOrderListRow(record)
        const workflow = asText(record.workflow_state).toLowerCase()
        if (!adapted.orderNo || !adapted.placedDate || workflow.includes("cancel")) return null
        return adapted
      })
      .filter((order): order is NonNullable<typeof order> => order != null)
      .sort((a, b) => b.placedDate.localeCompare(a.placedDate))

    if (!orders.length) return

    let cancelled = false
    const loadLastBought = async () => {
      const found: Record<string, string> = {}
      for (const order of orders.slice(0, 40)) {
        if (Object.keys(found).length === wanted.size) break
        try {
          const detail = await fetchOrderDetailsOnce(order.orderNo)
          if (cancelled) return
          const date = orderDetailDate(detail, order.placedDate)
          if (!date) continue
          for (const code of orderDetailItemCodes(detail)) {
            const key = code.toLowerCase()
            if (!wanted.has(key) || found[key]) continue
            found[key] = date
          }
        } catch {
          // A missing order detail leaves that order out of the last-bought lookup.
        }
      }
      if (!cancelled) setOrderLastBought(found)
    }

    void loadLastBought()
    return () => {
      cancelled = true
    }
  }, [buyAgainCodes, ordersData])

  if (isLoading || !user || customerLoading) return <ProfileShimmer />

  const handleLogout = async () => {
    await logout()
    router.push("/login")
  }

  // const handleEditProfile = () => {
  //   const section = document.getElementById("profile-details")
  //   if (!section) return
  //   const header = document.querySelector("header")
  //   const offset = (header?.getBoundingClientRect().height ?? 96) + 16
  //   const top = section.getBoundingClientRect().top + window.scrollY - offset
  //   scrollPageTo(Math.max(0, top))
  //   section.classList.add("pf-details-active")
  //   section.focus({ preventScroll: true })
  //   window.setTimeout(() => section.classList.remove("pf-details-active"), 1400)
  // }

  const displayName =
    asText(customer?.customer_name) || user.fullName || user.email || "Customer"
  const initials = initialsFrom(displayName)
  const customerSinceRaw =
    asText(customer?.customer_since) ||
    asText(customer?.creation) ||
    asText(customer?.created_on) ||
    asText(customer?.customer_creation)
  const customerSince = customerSinceRaw ? monthYear(customerSinceRaw) : null
  const email = asText(customer?.customer_email) || user.email
  const currencyCode = user.defaultCurrency || asText(customer?.default_currency)

  const contacts = Array.isArray(customer?.contact_list)
    ? (customer.contact_list as CustomerRecord[])
    : []
  const primaryContact =
    contacts.find((contact) => contact.is_primary_contact === 1 || contact.is_primary_contact === true) ||
    contacts[0] ||
    null
  const contactName =
    asText(primaryContact?.full_name) ||
    [asText(primaryContact?.first_name), asText(primaryContact?.last_name)].filter(Boolean).join(" ") ||
    user.fullName ||
    displayName
  const contactEmail = asText(primaryContact?.email_id) || email
  const contactMobile =
    asText(primaryContact?.mobile_no) || asText(customer?.customer_phone) || asText(primaryContact?.phone)
  const contactOffice = asText(primaryContact?.phone)
  const showOffice = Boolean(contactOffice && contactOffice !== contactMobile)

  const addresses = Array.isArray(customer?.address_list)
    ? (customer.address_list as CustomerRecord[])
    : []
  const primaryAddress =
    addresses.find((address) => address.is_primary_address === 1 || address.is_primary_address === true) ||
    addresses[0] ||
    null
  const addressLine = primaryAddress
    ? [asText(primaryAddress.address_line1) || asText(primaryAddress.address_line_1), asText(primaryAddress.address_line2) || asText(primaryAddress.address_line_2)]
        .filter(Boolean)
        .join(", ")
    : ""
  const suburb =
    asText(primaryAddress?.suburb) ||
    asText(primaryAddress?.town) ||
    asText(primaryAddress?.county)
  const city = asText(primaryAddress?.city)
  const state = asText(primaryAddress?.state)
  const postcode =
    asText(primaryAddress?.pincode) ||
    asText(primaryAddress?.postcode) ||
    asText(primaryAddress?.zip)

  const credit = accountStatus?.credit_status
  const creditLimit = asNumber(credit?.effective_credit_limit)
  const availableCredit = asNumber(credit?.available_credit)
  const creditUsed =
    asNumber(credit?.outstanding_for_credit_check) ??
    (creditLimit != null && availableCredit != null ? Math.max(0, creditLimit - availableCredit) : null)
  const hasCreditLimit = creditLimit != null && creditLimit > 0 && availableCredit != null
  const availablePercent = hasCreditLimit
    ? Math.round(Math.min(1, Math.max(0, availableCredit / creditLimit)) * 100)
    : null

  const outstanding =
    asNumber(customer?.total_outstanding) ?? asNumber(credit?.outstanding_for_credit_check)
  const today = toLocalISODate()
  const invoiceRows = (Array.isArray(invoicesData?.invoices) ? invoicesData.invoices : [])
    .map((invoice) => {
      const row = asRecord(invoice)
      if (!row) return null
      const amount =
        asNumber(row.outstanding_amount) ?? asNumber(row.outstanding) ?? asNumber(row.balance)
      const dueRaw =
        asText(row.due_date) || asText(row.payment_due_date) || asText(row.due)
      const due = dueRaw ? toIsoDate(dueRaw) : ""
      if (amount == null || amount <= 0 || !due) return null
      return { amount, due }
    })
    .filter((row): row is { amount: number; due: string } => row != null)
    .sort((a, b) => a.due.localeCompare(b.due))
  const overdueAmount = invoiceRows
    .filter((row) => row.due < today)
    .reduce((sum, row) => sum + row.amount, 0)
  const upcomingDue = invoiceRows
    .filter((row) => row.due >= today)
    .reduce<Array<{ amount: number; due: string }>>((groups, row) => {
      const last = groups[groups.length - 1]
      if (last && last.due === row.due) {
        last.amount += row.amount
        return groups
      }
      if (groups.length >= 2) return groups
      groups.push({ ...row })
      return groups
    }, [])
  const latestOrder = ((ordersData?.sales_orders ?? []) as unknown[])
    .map((row) => adaptSalesOrderListRow(row as Record<string, unknown>))
    .filter((order) => order.orderNo)
    .sort((a, b) => b.placedDate.localeCompare(a.placedDate))[0]
  const lastOrderDate = latestOrder?.placedDate || asText(customer?.last_order_date)

  const returnRequests = (returnsData?.return_requests ?? []) as CustomerRecord[]
  const returnsTotal =
    asNumber(returnsData?.pagination?.total_records) ?? returnRequests.length
  const openFlags = returnRequests.map(isOpenReturn)
  const hasReturnStatus = openFlags.some((flag) => flag !== null)
  const openReturns = openFlags.filter((flag) => flag === true).length
  const thisYear = new Date().getFullYear()
  const returnsThisYear = returnRequests.filter((request) => {
    const iso = toIsoDate(asText(request.date_of_request))
    return iso.startsWith(String(thisYear))
  }).length

  const handleAdd = async (row: CustomerRecord, origin: DOMRect | null) => {
    const itemCode = asText(row.item_code) || asText(row.name)
    const { rate, uom } = resolveOrderAgainRow(row)
    if (!itemCode || rate <= 0) {
      toast.error("Price unavailable for this item.")
      return
    }
    playAddToCartAnimation(origin)
    setBusyCode(itemCode)
    try {
      await addItem({
        item_code: itemCode,
        qty: 1,
        rate,
        warehouse: resolvedWarehouse,
        uom,
      })
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not add item to cart.")
    } finally {
      setBusyCode(null)
    }
  }

  const handleQty = async (row: CustomerRecord, nextQty: number) => {
    const itemCode = asText(row.item_code) || asText(row.name)
    const line = findCartLineByItemCode(cart?.items, itemCode)
    if (!line) return
    setBusyCode(itemCode)
    try {
      if (nextQty <= 0) await removeItem(line.name)
      else await updateItem(line.name, { qty: nextQty })
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update cart.")
    } finally {
      setBusyCode(null)
    }
  }

  return (
    <div className="pf">
      <section className="pf-hero">
        <div className="pf-wrap pf-hero-grid">
          <div className="pf-avatar" aria-hidden="true">{initials}</div>
          <div className="pf-hero-copy">
            <h1>{displayName}</h1>
            <p className="pf-hero-meta">
              Customer ID: <b>{user.customerId}</b>
              {customerSince ? (
                <>
                  {" · "}
                  Customer since: <b>{customerSince}</b>
                </>
              ) : null}
            </p>
          </div>
          <div className="pf-hero-actions">
            {/* Edit profile is hidden until the action is wired up.
            <button type="button" className="pf-btn" onClick={handleEditProfile}>
              <Pencil size={16} aria-hidden="true" />
              Edit profile
            </button>
            */}
            <button type="button" className="pf-btn pf-btn-logout" onClick={handleLogout}>
              <LogOut size={16} aria-hidden="true" />
              Log out
            </button>
          </div>
        </div>
      </section>

      <section className="pf-band pf-details-section" id="profile-details" tabIndex={-1}>
        <div className="pf-wrap">
          <div className="pf-head">
            <div>
              <h2>Profile details</h2>
              <p className="pf-sub">Contact and delivery details</p>
            </div>
          </div>
          <div className="pf-card pf-details">
            <DetailCell label="Full name" value={contactName} />
            <DetailCell label="Email" value={contactEmail} />
            <DetailCell label="Mobile" value={contactMobile} />
            {showOffice ? <DetailCell label="Office" value={contactOffice} /> : null}
          </div>
          <div className="pf-card pf-address">
            <div>
              <b className="pf-address-title">Delivery address</b>
            </div>
            {primaryAddress ? (
              <>
                <DetailCell label="Address line" value={addressLine} />
                {suburb && suburb !== city ? (
                  <DetailCell label="Suburb / town" value={displayPlace(suburb)} />
                ) : null}
                <DetailCell label="City" value={displayPlace(city)} />
                <DetailCell label="State" value={displayPlace(state)} />
                <DetailCell label="Postcode" value={postcode} />
              </>
            ) : (
              <div>
                <div className="pf-value">No address on file</div>
              </div>
            )}
          </div>
        </div>
      </section>

      <section className="pf-band pf-band-alt">
        <div className="pf-wrap">
          <div className="pf-head">
            <div>
              <h2>Your account at a glance</h2>
              <p className="pf-sub">Credit, payments and recent activity</p>
            </div>
          </div>
          <div className="pf-glance">
            <div>
              <div className="pf-colhead">Credit</div>
              {creditLoading ? (
                <div className="pf-shimmer pf-shimmer-panel" aria-label="Loading credit" />
              ) : hasCreditLimit ? (
                <>
                  <div className="pf-label">Credit available</div>
                  <div className="pf-big pf-big-credit">{formatPrice(availableCredit, currencyCode)}</div>
                  <div className="pf-bar" aria-hidden="true">
                    <span style={{ width: `${availablePercent ?? 0}%`, background: "#2e9c7a" }} />
                    {(availablePercent ?? 0) < 100 ? (
                      <span style={{ flex: 1, background: "#e0a33b" }} />
                    ) : null}
                  </div>
                  <div className="pf-scale">
                    <span>{formatScaleAmount(0, currencyCode)}</span>
                    <span>{availablePercent}% available</span>
                    <span>{formatScaleAmount(creditLimit, currencyCode)} limit</span>
                  </div>
                  <div className="pf-row">
                    <i className="pf-dot" style={{ background: "#2e9c7a" }} />
                    <span>Credit available</span>
                    <b>{formatPrice(availableCredit, currencyCode)}</b>
                  </div>
                  {creditUsed != null ? (
                    <div className="pf-row">
                      <i className="pf-dot" style={{ background: "#e0a33b" }} />
                      <span>Credit used</span>
                      <b>{formatPrice(creditUsed, currencyCode)}</b>
                    </div>
                  ) : null}
                  <div className="pf-row">
                    <i className="pf-dot" style={{ border: "2px solid #5b6a62" }} />
                    <span>Credit limit</span>
                    <b>{formatPrice(creditLimit, currencyCode)}</b>
                  </div>
                </>
              ) : resolveCreditWidgetState(accountStatus).kind !== "no-limit" ? (
                <>
                  <div className="pf-label">Credit</div>
                  <div className="pf-big">—</div>
                  <p className="pf-sub">Credit details are unavailable right now.</p>
                </>
              ) : (
                <>
                  <div className="pf-label">Credit limit</div>
                  <div className="pf-big">Not set</div>
                  <p className="pf-sub">This account does not have a credit limit.</p>
                </>
              )}
            </div>

            <div>
              <div className="pf-colhead">
                Outstanding
                <Link className="pf-link" href="/statements">
                  View statement
                  <ArrowRight size={15} aria-hidden="true" />
                </Link>
              </div>
              <div className="pf-label">Total outstanding</div>
              <div className={outstanding != null && outstanding > 0 ? "pf-big pf-big-due" : "pf-big"}>
                {outstanding != null ? formatPrice(outstanding, currencyCode) : "—"}
              </div>
              {outstanding != null && outstanding > 0 ? (
                <div className="pf-bar" aria-hidden="true">
                  <span
                    style={{
                      width: `${Math.min(100, ((upcomingDue[0]?.amount ?? outstanding) / outstanding) * 100)}%`,
                      background: "#c2410c",
                    }}
                  />
                  {(upcomingDue[0]?.amount ?? outstanding) < outstanding ? (
                    <span style={{ flex: 1, background: "#e0a33b" }} />
                  ) : null}
                </div>
              ) : null}
              {invoicesLoading ? (
                <div className="pf-shimmer pf-shimmer-line" aria-label="Loading due invoices" />
              ) : (
                <>
                  {outstanding != null && outstanding > 0
                    ? upcomingDue.map((invoice, index) => (
                        <div key={invoice.due} className="pf-row">
                          <i
                            className="pf-dot"
                            style={{ background: index === 0 ? "#c2410c" : "#e0a33b" }}
                          />
                          <span>Due {formatOrderDateShort(invoice.due)}</span>
                          <b>{formatPrice(invoice.amount, currencyCode)}</b>
                        </div>
                      ))
                    : null}
                  {!invoicesLoading && invoicesData ? (
                    <div className="pf-row">
                      <i className="pf-dot" style={{ border: "2px solid #5b6a62" }} />
                      <span>Overdue</span>
                      <b>{formatPrice(overdueAmount, currencyCode)}</b>
                    </div>
                  ) : null}
                </>
              )}
            </div>

            <div className="pf-glance-activity">
              <div>
                <div className="pf-colhead">
                  Last order
                  <Link
                    className="pf-link"
                    href={latestOrder ? `/orders/${encodeURIComponent(latestOrder.orderNo)}` : "/orders"}
                  >
                    View order
                    <ArrowRight size={15} aria-hidden="true" />
                  </Link>
                </div>
                {ordersLoading && !lastOrderDate ? (
                  <div className="pf-shimmer pf-shimmer-line" />
                ) : latestOrder || lastOrderDate ? (
                  <>
                    <div className="pf-row">
                      <span>Order date</span>
                      <b>{lastOrderDate ? formatDate(toIsoDate(lastOrderDate) || lastOrderDate) : "—"}</b>
                    </div>
                    {latestOrder ? (
                      <div className="pf-row">
                        <span>Order number</span>
                        <b>{latestOrder.orderNo}</b>
                      </div>
                    ) : null}
                    {latestOrder?.status ? (
                      <div className="pf-row">
                        <span>Status</span>
                        <b className={latestOrder.status === "Delivered" ? "pf-status-ok" : undefined}>
                          {latestOrder.status === "Delivered" ? "● " : ""}
                          {latestOrder.status}
                        </b>
                      </div>
                    ) : null}
                  </>
                ) : (
                  <p className="pf-sub">No recent order</p>
                )}

              </div>
              <div>
                <div className="pf-colhead">
                  Returns
                  <Link className="pf-link" href="/return-requests">
                    Manage requests
                    <ArrowRight size={15} aria-hidden="true" />
                  </Link>
                </div>
                {returnsLoading ? (
                  <div className="pf-shimmer pf-shimmer-line" />
                ) : (
                  <>
                    <div className="pf-row">
                      <span>Open requests</span>
                      <b>{hasReturnStatus ? openReturns : returnsTotal}</b>
                    </div>
                    <div className="pf-row">
                      <span>Requests this year</span>
                      <b>{returnsThisYear}</b>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="pf-band">
        <div className="pf-wrap">
          <div className="pf-head">
            <div>
              <h2>Previously bought</h2>
              <p className="pf-sub">Your recent products, ready to order again</p>
            </div>
            <Link className="pf-link" href="/orders">
              View order history
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>
          {boughtLoading ? (
            <div className="pf-scroll" aria-busy="true" aria-label="Loading previously bought products">
              {Array.from({ length: 4 }, (_, index) => (
                <div key={index} className="pf-shimmer pf-shimmer-product" />
              ))}
            </div>
          ) : buyAgainItems.length === 0 ? (
            <p className="pf-empty">No previously bought products to show yet.</p>
          ) : (
            <ProductRail label="Previously bought products">
              {buyAgainItems.map((row) => {
                const itemCode = asText(row.item_code) || asText(row.name)
                const name = toPlainText(asText(row.item_name) || itemCode)
                const imageSources = rowImageSources(row, itemImageMap?.[itemCode])
                const line = findCartLineByItemCode(cart?.items, itemCode)
                const qty = line?.qty ?? 0
                const { rate, uom } = resolveOrderAgainRow(row)
                const busy = busyCode === itemCode
                const pack = itemPack(row)
                const history = lastFiveHistory(row)
                const totalQty =
                  positiveNumber(row.total_qty_purchased) ??
                  positiveNumber(row.total_qty) ??
                  positiveNumber(row.purchase_count)
                const boughtOn = lastBoughtDate(row) || orderLastBought[itemCode.toLowerCase()] || ""
                const boughtOnIso = boughtOn ? toIsoDate(boughtOn) : ""
                const boughtOnShort = boughtOnIso ? formatOrderDateShort(boughtOnIso) : ""
                const href = `/products/${encodeURIComponent(itemCode)}`
                return (
                  <article key={itemCode} className="pf-product">
                    <div className="pf-media">
                      <ProfileProductImage href={href} sources={imageSources} name={name} />
                      <span className="pf-tag pf-tag-top">
                        <b>{name}</b>
                        {pack || null}
                      </span>
                      {rate > 0 ? (
                        <span className="pf-tag pf-tag-bottom">
                          <b>{formatPrice(rate, currencyCode)}</b>
                          {" / "}
                          {uom}
                        </span>
                      ) : null}
                    </div>
                    <div className="pf-info">
                      {history || totalQty ? (
                        <div className="pf-history">
                          {history ? (
                            <span>
                              Last 5 <b>{history}</b>
                            </span>
                          ) : totalQty != null ? (
                            <span>
                              Bought <b>{formatQty(totalQty)}</b>
                            </span>
                          ) : null}
                          {totalQty != null && history ? (
                            <span>
                              Total <b>{formatQty(totalQty)}</b>
                            </span>
                          ) : null}
                        </div>
                      ) : null}
                      {boughtOnShort && boughtOnShort !== "—" ? (
                        <span>Last bought {boughtOnShort}</span>
                      ) : null}
                      {qty > 0 && line ? (
                        <div className="pf-stepper">
                          <button
                            type="button"
                            aria-label={`Remove one ${name}`}
                            disabled={busy}
                            onClick={() => handleQty(row, qty - 1)}
                          >
                            −
                          </button>
                          <span>{qty} in cart</span>
                          <button
                            type="button"
                            aria-label={`Add one ${name}`}
                            disabled={busy}
                            onClick={() => handleQty(row, qty + 1)}
                          >
                            +
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="pf-add"
                          disabled={busy || rate <= 0}
                          onClick={(event) => handleAdd(row, event.currentTarget.getBoundingClientRect())}
                        >
                          Add
                        </button>
                      )}
                    </div>
                  </article>
                )
              })}
            </ProductRail>
          )}
        </div>
      </section>

      <section className="pf-wishlist">
        <div className="pf-wrap">
          <WishlistSection />
        </div>
      </section>
    </div>
  )
}
