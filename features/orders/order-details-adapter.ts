import { getFirstImageUrl } from "@/lib/utils/image-url"
import { hasInvoiceStatus, mapWorkflowToMyOrderStatus } from "./my-orders-status"
import type {
  OrderDetailsItem,
  OrderDetailsOfferedItem,
  OrderDetailsScheme,
  OrderDetailsTaxInfo,
  OrderDetailsView,
} from "./order-details-types"

const toDateOnly = (value: unknown): string => {
  if (value == null || value === "") return ""
  const s = String(value).trim()
  if (!s) return ""
  return s.slice(0, 10)
}

const toNumber = (value: unknown): number => {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

const stripHtmlBreaks = (html: string): string =>
  html.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "").trim()

const firstNonEmptyString = (...values: unknown[]): string => {
  for (const value of values) {
    if (value == null || value === "") continue
    const s = String(value).trim()
    if (s) return s
  }
  return ""
}

/** Prefer header warehouse; else first line item warehouse (ERPNext SO Item). */
const resolveWarehouseName = (
  order: Record<string, unknown>,
  itemRows: Record<string, unknown>[],
  fallbackWarehouse?: string | null
): string => {
  const fromHeader = firstNonEmptyString(
    order.set_warehouse,
    order.warehouse,
    order.default_warehouse,
    order.warehouse_name,
    order.target_warehouse,
    order.fulfilment_warehouse,
    order.fulfillment_warehouse
  )
  if (fromHeader) return fromHeader

  for (const row of itemRows) {
    const fromItem = firstNonEmptyString(
      row.warehouse,
      row.target_warehouse,
      row.set_warehouse,
      row.warehouse_name
    )
    if (fromItem) return fromItem
  }

  // TODO(api): order-level warehouse missing on get_order_details for some SOs
  return firstNonEmptyString(fallbackWarehouse) || "—"
}

const resolveShipToAddress = (order: Record<string, unknown>): string => {
  const raw = firstNonEmptyString(
    order.shipping_address,
    order.shipping_address_display,
    order.address_display,
    order.customer_address,
    order.delivery_address,
    order.shipping_address_name
  )
  return raw ? stripHtmlBreaks(raw) : "—"
}

/**
 * Display percent for a line's GST rate from API fields.
 * Does not compute tax amounts — only formats the rate label.
 * TODO(api): confirm whether line gst_rate is fraction (0.1) or percent (10).
 */
const resolveLineGstDisplay = (
  row: Record<string, unknown>
): { gstRate: number | null; gstFree: boolean } => {
  if (
    row.is_gst_free === 1 ||
    row.is_gst_free === true ||
    row.gst_free === 1 ||
    row.gst_free === true ||
    String(row.gst_category ?? "").toLowerCase().includes("exempt")
  ) {
    return { gstRate: null, gstFree: true }
  }

  const candidates = [
    row.gst_rate,
    row.tax_rate,
    row.item_tax_rate,
    row.gst_percentage,
    row.gst,
  ]
  for (const raw of candidates) {
    if (raw == null || raw === "") continue
    const n = Number(raw)
    if (!Number.isFinite(n) || n < 0) continue
    if (n === 0) return { gstRate: 0, gstFree: true }
    // Prefer percent form for the label (10 not 0.1)
    const pct = n > 0 && n <= 1 ? Math.round(n * 10000) / 100 : n
    return { gstRate: pct, gstFree: false }
  }

  // TODO(api): line-level GST rate not present on get_order_details
  return { gstRate: null, gstFree: false }
}

const adaptScheme = (row: Record<string, unknown>, qty: number): OrderDetailsScheme | null => {
  // TODO(api): confirm scheme fields on sales order lines
  const buy = toNumber(row.scheme_buy ?? row.buy_qty ?? row.pricing_rule_buy)
  const free = toNumber(row.scheme_free ?? row.free_qty_rule ?? row.pricing_rule_free)
  const freeUnits =
    row.free_units_included != null
      ? toNumber(row.free_units_included)
      : row.free_qty != null
        ? toNumber(row.free_qty)
        : buy > 0 && free > 0
          ? Math.floor(qty / buy) * free
          : 0

  const flagFromApi = row.scheme_label ?? row.scheme_flag
  if (flagFromApi && freeUnits > 0) {
    return {
      flagLabel: String(flagFromApi),
      buy,
      free,
      freeUnitsIncluded: freeUnits,
    }
  }
  if (buy > 0 && free > 0 && freeUnits > 0) {
    return {
      flagLabel: `${buy}+${free}`,
      buy,
      free,
      freeUnitsIncluded: freeUnits,
    }
  }
  return null
}

const adaptOfferedItem = (row: Record<string, unknown>): OrderDetailsOfferedItem | null => {
  // TODO(api): confirm offered / free-item payload on order lines
  const name = String(
    row.offered_item_name ?? row.free_item_name ?? row.free_item ?? ""
  ).trim()
  const qty = toNumber(row.offered_item_qty ?? row.free_item_qty ?? row.offered_qty)
  if (name && qty > 0) return { name, qty }

  const nested = row.free_item_data ?? row.offered_item
  if (nested && typeof nested === "object") {
    const o = nested as Record<string, unknown>
    const n = String(o.item_name ?? o.name ?? o.item_code ?? "").trim()
    const q = toNumber(o.qty ?? o.quantity ?? 1)
    if (n && q > 0) return { name: n, qty: q }
  }
  return null
}

const adaptLineItem = (row: Record<string, unknown>): OrderDetailsItem => {
  const productId = String(row.item_code ?? row.itemCode ?? "").trim()
  const name = String(row.item_name ?? row.itemName ?? productId).trim() || productId
  const qty = toNumber(row.qty ?? row.item_quantity ?? row.quantity ?? 1)
  const unit =
    row.uom != null
      ? String(row.uom)
      : row.stock_uom != null
        ? String(row.stock_uom)
        : "Unit"

  let unitPrice = row.rate != null ? toNumber(row.rate) : 0
  const lineAmount = toNumber(
    row.amount ?? row.net_amount ?? row.base_amount ?? (unitPrice > 0 ? unitPrice * qty : 0)
  )
  if ((!unitPrice || unitPrice <= 0) && qty > 0 && lineAmount > 0) {
    unitPrice = lineAmount / qty
  }

  const imageRaw =
    row.image ?? row.image_url ?? row.website_image ?? row.thumbnail ?? row.item_image
  const imageUrl = getFirstImageUrl(imageRaw as string | string[] | null | undefined)

  const { gstRate, gstFree } = resolveLineGstDisplay(row)

  return {
    productId,
    isFree: Boolean(Number(row.is_free_item)),
    name,
    imageUrl,
    qty,
    unit,
    unitPrice,
    lineAmount,
    gstRate,
    gstFree,
    scheme: adaptScheme(row, qty),
    offeredItem: adaptOfferedItem(row),
  }
}

const buildTaxInfo = (
  hasInvoice: boolean,
  orderLevelGstPct: number | null
): OrderDetailsTaxInfo => {
  // Prompt: Prices exclude GST; invoice availability line.
  // Prototype also shows "GST {pct}% · …" when a single rate exists.
  // TODO(api): confirm which tax fields to show when rates differ per line.
  const primary =
    orderLevelGstPct != null && orderLevelGstPct > 0
      ? `GST ${orderLevelGstPct}% · Prices exclude GST`
      : "Prices exclude GST"
  const secondary = hasInvoice
    ? "Tax invoice available"
    : "Tax invoice issued once invoiced"
  return { primary, secondary }
}

export type AdaptOrderDetailsOptions = {
  fallbackOrderId?: string
  /** Used only when order + lines have no warehouse (customer default). */
  fallbackWarehouse?: string | null
}

/**
 * Typed adapter from `get_order_details` message → Order Details view model.
 * Never recalculates GST totals — amounts come from the API as-is.
 */
export const adaptOrderDetails = (
  detail: unknown,
  fallbackOrderIdOrOptions?: string | AdaptOrderDetailsOptions
): OrderDetailsView | null => {
  const options: AdaptOrderDetailsOptions =
    typeof fallbackOrderIdOrOptions === "string" || fallbackOrderIdOrOptions == null
      ? { fallbackOrderId: fallbackOrderIdOrOptions ?? undefined }
      : fallbackOrderIdOrOptions

  if (!detail || typeof detail !== "object") return null
  const m = detail as Record<string, unknown>

  // Soft failures / exception payloads must not render as a real order
  const softStatus = String(m.status ?? "").trim().toLowerCase()
  if (softStatus === "error" || m.exc || m.exc_type) return null

  // Require a real Sales Order id from the API — never invent one from the URL alone
  const orderNo = String(m.order_id ?? m.name ?? "").trim()
  if (!orderNo) return null

  const itemsRaw = Array.isArray(m.order_items)
    ? m.order_items
    : Array.isArray(m.items)
      ? m.items
      : []
  const itemRows = itemsRaw.filter(
    (row): row is Record<string, unknown> => row != null && typeof row === "object"
  )
  const items = itemRows.map(adaptLineItem)

  const invoices = Array.isArray(m.invoices) ? m.invoices : []
  const firstInvoice =
    invoices.find((row) => row != null && typeof row === "object") as
      | Record<string, unknown>
      | undefined
  const invoiceId = firstInvoice
    ? String(firstInvoice.name ?? firstInvoice.invoice_id ?? firstInvoice.invoice_name ?? "").trim() ||
      null
    : null

  const workflow = (m.order_workflow_status ??
    m.workflow_status ??
    m.workflow_state ??
    null) as string | null
  const placedDate = toDateOnly(m.order_date ?? m.transaction_date)
  const grandTotal = toNumber(m.order_grand_total ?? m.grand_total)

  // Empty shell (invalid id that still 200s) — e.g. /orders/kunal with no SO fields
  const hasOrderSignal =
    items.length > 0 ||
    Boolean(placedDate) ||
    grandTotal > 0 ||
    Boolean(workflow) ||
    Boolean(invoiceId)
  if (!hasOrderSignal) return null

  const status = mapWorkflowToMyOrderStatus(workflow) || "Reviewing"
  const hasInvoice = invoices.length > 0 || hasInvoiceStatus(status)

  const shipToAddress = resolveShipToAddress(m)
  const warehouseName = resolveWarehouseName(m, itemRows, options.fallbackWarehouse)

  // Amounts — API values only (no FE GST math)
  const itemSubtotal = toNumber(
    m.order_net_total ?? m.net_total ?? m.total ?? m.order_total ?? m.net_total_export
  )
  const discountTotal = toNumber(
    m.discount_amount ?? m.total_discount ?? m.order_discount_amount ?? m.additional_discount_amount
  )
  const gstTotal = toNumber(
    m.order_total_taxes_and_charges ?? m.total_taxes_and_charges ?? m.total_taxes ?? m.total_tax
  )

  // Optional order-level GST % for tax info copy only (not used for amounts)
  let orderLevelGstPct: number | null = null
  const taxPctRaw = m.gst_rate ?? m.tax_rate ?? m.default_gst_rate
  if (taxPctRaw != null && taxPctRaw !== "") {
    const n = Number(taxPctRaw)
    if (Number.isFinite(n) && n > 0) {
      orderLevelGstPct = n > 0 && n <= 1 ? Math.round(n * 10000) / 100 : n
    }
  }

  const currency =
    typeof m.currency === "string"
      ? m.currency
      : typeof m.default_currency === "string"
        ? m.default_currency
        : undefined

  // invoiceUrl: no public URL from API — page opens PDF blob; keep null and use invoiceId
  // TODO(api): stable public invoice URL if available
  const invoiceUrl = hasInvoice ? `#invoice-${orderNo}` : null

  return {
    orderNo,
    placedDate,
    deliveredOrExpectedDate:
      toDateOnly(m.delivery_date ?? m.expected_delivery_date) || null,
    status,
    shipToAddress,
    warehouseName,
    invoiceUrl,
    invoiceId,
    discountTotal,
    gstTotal,
    itemSubtotal,
    grandTotal,
    currency,
    taxInfo: buildTaxInfo(hasInvoice, orderLevelGstPct),
    items,
  }
}
