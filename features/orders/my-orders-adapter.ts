import { getFirstImageUrl } from "@/lib/utils/image-url"
import { mapWorkflowToMyOrderStatus, hasInvoiceStatus } from "./my-orders-status"
import type { MyOrder, MyOrderItem } from "./my-orders-types"

/** Normalize ERP dates to YYYY-MM-DD for client range compares. */
const toDateOnly = (value: unknown): string => {
  if (value == null || value === "") return ""
  const s = String(value).trim()
  if (!s) return ""
  // ISO / YYYY-MM-DD (optionally with time)
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10)
  // DD-MM-YYYY (OrderIT list/API often returns this)
  const dmyDash = s.match(/^(\d{1,2})-(\d{1,2})-(\d{4})/)
  if (dmyDash) {
    const [, d, m, y] = dmyDash
    return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`
  }
  // DD/MM/YYYY
  const dmySlash = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/)
  if (dmySlash) {
    const [, d, m, y] = dmySlash
    return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`
  }
  return ""
}

const toNumber = (value: unknown): number => {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

export const adaptSalesOrderListRow = (raw: Record<string, unknown>): MyOrder => {
  const orderNo = String(raw.name ?? raw.order_id ?? "").trim()
  const placedDate = toDateOnly(raw.transaction_date ?? raw.order_date)
  const expectedOrDeliveredDate = toDateOnly(raw.delivery_date) || null
  const workflow = (raw.workflow_state ?? raw.workflow_status ?? null) as string | null
  const status = mapWorkflowToMyOrderStatus(workflow) || "Reviewing"
  const total = toNumber(raw.grand_total)
  const shipToName = String(raw.customer_name ?? raw.ship_to ?? "").trim() || "—"
  // TODO(api): confirm list payload field for line count (item_count / total_qty / etc.)
  const itemCountRaw = raw.item_count ?? raw.items_count ?? raw.total_items
  const itemCount =
    itemCountRaw != null && Number.isFinite(Number(itemCountRaw))
      ? Math.max(0, Math.round(Number(itemCountRaw)))
      : undefined

  return {
    orderNo,
    placedDate,
    expectedOrDeliveredDate,
    status,
    total,
    shipToName,
    items: [],
    itemCount,
    hasInvoice: hasInvoiceStatus(status),
    currency: typeof raw.currency === "string" ? raw.currency : undefined,
  }
}

const adaptLineItem = (row: Record<string, unknown>): MyOrderItem => {
  const itemCode = String(row.item_code ?? row.itemCode ?? "").trim()
  const name = String(row.item_name ?? row.itemName ?? itemCode).trim()
  const qty = toNumber(row.qty ?? row.item_quantity ?? row.quantity ?? 1)
  const imageRaw =
    row.image ?? row.image_url ?? row.website_image ?? row.thumbnail ?? row.item_image
  const imageUrl = getFirstImageUrl(
    imageRaw as string | string[] | null | undefined
  )
  const uom = row.uom != null ? String(row.uom) : row.stock_uom != null ? String(row.stock_uom) : undefined
  let rate = row.rate != null ? toNumber(row.rate) : undefined
  if ((rate == null || rate <= 0) && qty > 0) {
    const amount = row.amount ?? row.net_amount ?? row.base_amount
    if (amount != null && Number.isFinite(Number(amount))) {
      rate = toNumber(amount) / qty
    }
  }

  return { itemCode, name, imageUrl, qty, uom, rate, isFree: Boolean(Number(row.is_free_item)) }
}

export const adaptOrderDetailsIntoMyOrder = (base: MyOrder, detail: unknown): MyOrder => {
  if (!detail || typeof detail !== "object") return base
  const m = detail as Record<string, unknown>
  const itemsRaw = Array.isArray(m.order_items)
    ? m.order_items
    : Array.isArray(m.items)
      ? m.items
      : []
  const items = itemsRaw
    .filter((row): row is Record<string, unknown> => row != null && typeof row === "object")
    .map(adaptLineItem)

  const invoices = Array.isArray(m.invoices) ? m.invoices : []
  const workflow =
    (m.order_workflow_status ?? m.workflow_status ?? m.workflow_state ?? null) as string | null
  const status = mapWorkflowToMyOrderStatus(workflow) || base.status

  // My Orders "Ship to" is the customer / ship-to name — not the full street address
  // (address belongs on Order Details). Prefer detail customer_name, else keep list value.
  const shipToName =
    String(m.customer_name ?? m.ship_to ?? "").trim() || base.shipToName

  const placedDate = toDateOnly(m.order_date ?? m.transaction_date) || base.placedDate
  const expectedOrDeliveredDate =
    toDateOnly(m.delivery_date ?? m.expected_delivery_date) || base.expectedOrDeliveredDate

  const total = toNumber(m.order_grand_total ?? m.grand_total) || base.total
  const currency =
    typeof m.currency === "string"
      ? m.currency
      : typeof m.default_currency === "string"
        ? m.default_currency
        : base.currency

  const nextItems = items.length ? items : base.items
  return {
    ...base,
    placedDate,
    expectedOrDeliveredDate,
    status,
    total,
    shipToName,
    items: nextItems,
    itemCount: nextItems.length || base.itemCount,
    hasInvoice: invoices.length > 0 || hasInvoiceStatus(status) || base.hasInvoice,
    currency,
  }
}