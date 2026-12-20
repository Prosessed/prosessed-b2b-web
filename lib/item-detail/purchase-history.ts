import type { RelatedApiItem } from "@/lib/item-detail/related-items"
import { getBoughtBeforeLabel } from "@/lib/item-detail/related-items"
import { normalizeItemCode } from "@/lib/cart/utils"
import type { LastOrderInfo } from "@/lib/item-detail/last-order"

/**
 * "Bought before" chip on PDP (not the related carousel).
 * Returns label text for the chip, or null when purchase history should not be shown.
 */
export const resolveItemBoughtBeforeChip = (
  product: Record<string, unknown> | null | undefined,
  mostBoughtRow: RelatedApiItem | null | undefined
): string | null => {
  if (!product) return null
  const onProduct =
    product.previously_bought === true ||
    product.previously_bought === 1 ||
    product.bought_before === true

  if (onProduct) {
    const label = getBoughtBeforeLabel(product as RelatedApiItem)
    return label
  }

  if (!mostBoughtRow?.item_code) return null
  const label = getBoughtBeforeLabel(mostBoughtRow)
  return label
}

export const lastOrderFromPurchaseRow = (
  row: RelatedApiItem | null | undefined
): LastOrderInfo | null => {
  if (!row) return null
  const qty =
    Number(row.last_qty) ||
    Number(row.last_ordered_qty) ||
    Number(row.ordered_qty) ||
    Number(row.qty) ||
    Number(row.total_qty) ||
    Number(row.purchase_count) ||
    0
  if (!Number.isFinite(qty) || qty <= 0) return null
  const uom =
    row.default_sales_uom?.trim() ||
    row.stock_uom?.trim() ||
    row.uom?.trim() ||
    row.uoms?.[0]?.uom?.trim() ||
    "Unit"
  return {
    qty,
    uom,
    dateLabel: "Previously ordered",
  }
}

export const findMostBoughtRow = (
  items: RelatedApiItem[],
  itemCode: string
): RelatedApiItem | null => {
  const key = normalizeItemCode(itemCode)
  if (!key) return null
  return (
    items.find((row) => normalizeItemCode(row.item_code || "") === key) ?? null
  )
}