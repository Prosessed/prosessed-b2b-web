/** Pure cart rules, kept apart from the provider so they can be tested. */
import { adaptCatalogProduct } from "@/features/products/all-products-adapter"
import { normalizeItemCode } from "@/lib/cart/utils"
import { toPlainText } from "@/lib/utils/html"
import {
  normalizeUomKey,
  resolveQuantityPrice,
  type QuantityPricing,
} from "@/lib/utils/pricing"

export const MAX_LINE_QTY = 99_999
/** How long a local cart outranks an empty reply after the tab wrote to the server. */
const RECENT_WRITE_MS = 5000

const positive = (value: unknown): number => {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? n : 0
}

type PricedProduct = {
  default_sales_uom?: string
  uom?: string
  stock_uom?: string
  price_list_rate?: unknown
  quantity_pricing?: unknown
  uoms?: Array<{ uom?: string; price_list_rate?: unknown }>
}

/** Unit price for the unit and quantity given. 0 means "no price for this unit". */
export const resolveLineRate = (
  product: PricedProduct,
  uom: string | null | undefined,
  qty: number
): number => {
  const tier = resolveQuantityPrice({
    quantityPricing: product.quantity_pricing as QuantityPricing | undefined,
    selectedUom: uom,
    qty: Math.max(1, qty),
  })
  if (tier) return tier.sellPrice

  const key = normalizeUomKey(uom)
  const row = product.uoms?.find((u) => normalizeUomKey(u?.uom) === key)
  const fromRow = positive(row?.price_list_rate)
  if (fromRow) return fromRow

  const defaultKey = normalizeUomKey(
    product.default_sales_uom || product.uom || product.stock_uom
  )
  // The top-level price belongs to the default unit only.
  if (!product.uoms?.length || key === defaultKey) return positive(product.price_list_rate)
  return 0
}

/** Price and unit of a "previously bought" row, taken from the same source. */
export const resolveOrderAgainRow = (row: unknown): { rate: number; uom: string } => {
  const product = adaptCatalogProduct(row)
  const source = (row ?? {}) as Record<string, unknown> & { uoms?: unknown[] }
  const hasUnit = Boolean(
    source.default_sales_uom || source.uom || source.stock_uom || source.uoms?.length
  )
  return { rate: positive(product.price), uom: hasUnit ? product.unit : "Unit" }
}

type MergeableLine = { item_code: string; qty: number; uom?: string }

const sameUnit = (a: { uom?: string }, b: { uom?: string }) =>
  !a.uom || !b.uom || normalizeUomKey(a.uom) === normalizeUomKey(b.uom)

/**
 * One line per item. Repeat adds in the same unit add up; a different unit
 * replaces the line, because the cart holds an item in one unit only.
 */
export const mergeCartItems = <T extends MergeableLine>(items: T[]): T[] => {
  const map = new Map<string, T>()
  for (const item of items) {
    const key = normalizeItemCode(item.item_code)
    if (!key) continue
    const prev = map.get(key)
    map.set(
      key,
      prev && sameUnit(prev, item)
        ? { ...prev, qty: (prev.qty || 0) + (item.qty || 0) }
        : { ...item }
    )
  }
  return Array.from(map.values())
}

/** Quantity of an existing line after adding `item` to it. */
export const addedQty = (existing: MergeableLine, item: MergeableLine): number =>
  sameUnit(existing, item) ? (existing.qty || 0) + (item.qty || 0) : item.qty || 0

type SyncLine = {
  qty?: number
  uom?: string
  rate?: number
  warehouse?: string
  custom_quotation_item_details?: string
  /** The page recalculated this rate (unit or quantity tier), so it must be sent. */
  client_rate?: boolean
}

/** The update_item body needed to bring a server line in line with the local one. */
export const lineUpdateForSync = (server: SyncLine, local: SyncLine) => {
  const note = local.custom_quotation_item_details
  const uomChanged = Boolean(server.uom && local.uom && server.uom !== local.uom)
  const repriced = Boolean(local.client_rate) && local.rate !== server.rate
  const changed =
    (server.qty || 0) !== local.qty ||
    uomChanged ||
    repriced ||
    Boolean(note && note !== server.custom_quotation_item_details)
  if (!changed) return null

  return {
    qty: local.qty,
    uom: local.uom,
    warehouse: local.warehouse,
    ...((uomChanged || repriced) && positive(local.rate) ? { rate: local.rate } : {}),
    ...(note ? { custom_quotation_item_details: note } : {}),
  }
}

/** Lines at $0 that the server did not mark as free. Ordering them is allowed. */
export const zeroPriceLines = <
  T extends { rate?: number; discount_percentage?: number; is_free_item?: unknown },
>(
  items: T[]
): T[] =>
  items.filter(
    (line) =>
      !positive(line.rate) &&
      !Number(line.is_free_item) &&
      Number(line.discount_percentage ?? 0) < 100
  )

export const zeroPriceNotice = <
  T extends { item_code?: string; item_name?: string; rate?: number },
>(
  items: T[]
): string | null => {
  const names = zeroPriceLines(items).map((l) => toPlainText(l.item_name) || l.item_code)
  if (!names.length) return null
  const has = names.length === 1 ? "has" : "have"
  return `${names.join(", ")} ${has} a $0.00 price and will be ordered at no charge. Check this is intended.`
}

/** A typed quantity, or null when the entry should be ignored. */
export const parseQtyInput = (raw: string): number | null => {
  const n = Math.floor(Number(raw.trim() || NaN))
  if (!Number.isFinite(n) || n < 1) return null
  return Math.min(n, MAX_LINE_QTY)
}

type CartLike = {
  name?: string
  items?: Array<{ name?: string; image?: string; item_group?: string }>
}

/** Some write replies are summaries; keep the details already on screen. */
export const mergeCartResponse = <T extends CartLike>(previous: T | null, next: T): T => {
  if (!previous || previous.name !== next.name) return next
  const byName = new Map((previous.items || []).map((line) => [line.name, line]))
  return {
    ...previous,
    ...next,
    // A server reply replaces any totals worked out in the browser.
    ...{ tax_pending: false },
    items: (next.items || []).map((line) => {
      const old = byName.get(line.name)
      if (!old) return line
      return {
        ...old,
        ...line,
        image: line.image || old.image,
        item_group: line.item_group || old.item_group,
      }
    }),
  }
}

/** Whether to keep showing local lines when the server says there is no cart. */
export const shouldKeepLocalCart = (state: {
  serverHasCart: boolean
  localHasItems: boolean
  dirty: boolean
  msSinceWrite: number
  ok: boolean
}): boolean =>
  !state.serverHasCart &&
  state.localHasItems &&
  (!state.ok || state.dirty || state.msSinceWrite < RECENT_WRITE_MS)
