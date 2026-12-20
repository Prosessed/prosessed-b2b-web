/**
 * Last-ordered strip data for Item Detail.
 * TODO(api): dedicated last-order fields on get_item_details are not documented.
 * We read optional aliases if the backend already sends them.
 */

export type LastOrderInfo = {
  qty: number
  uom: string
  dateLabel: string
  cadenceLabel?: string
}

const asNumber = (v: unknown): number | null => {
  const n = Number(v)
  return Number.isFinite(n) && n > 0 ? n : null
}

const asString = (v: unknown): string =>
  typeof v === "string" ? v.trim() : v != null ? String(v).trim() : ""

export const resolveLastOrder = (
  product: Record<string, unknown> | null | undefined
): LastOrderInfo | null => {
  if (!product) return null

  const nested =
    (product.last_order as Record<string, unknown> | undefined) ||
    (product.last_ordered as Record<string, unknown> | undefined) ||
    null

  const qty =
    asNumber(nested?.qty) ??
    asNumber(nested?.n) ??
    asNumber(product.last_ordered_qty) ??
    asNumber(product.last_purchase_qty)

  const uom =
    asString(nested?.uom) ||
    asString(nested?.unit) ||
    asString(product.last_ordered_uom) ||
    asString(product.last_purchase_uom)

  const dateLabel =
    asString(nested?.date) ||
    asString(nested?.date_label) ||
    asString(product.last_ordered_date) ||
    asString(product.last_purchase_date)

  if (!qty) return null

  const resolvedUom = uom || asString(product.stock_uom) || asString(product.uom) || "Unit"

  return {
    qty,
    uom: resolvedUom,
    dateLabel: dateLabel || "Previously ordered",
    cadenceLabel:
      asString(nested?.every) ||
      asString(nested?.cadence) ||
      asString(product.last_order_cadence) ||
      undefined,
  }
}
