/** Pure rules for reading and clearing the server cart. */
import { isQuotationGone } from "@/lib/api/cart"
import { normalizeItemCode } from "@/lib/cart/utils"

export { isQuotationGone }

/**
 * Read a quotation. An ordered or emptied one answers "Quotation not found",
 * so it is read again without the id to get whatever cart is open now.
 */
export const readServerCart = async <T>(
  read: (quotationId?: string) => Promise<T | null>,
  quotationId: string | undefined
): Promise<{ cart: T | null; gone: boolean }> => {
  try {
    return { cart: await read(quotationId), gone: false }
  } catch (err) {
    if (!isQuotationGone(err)) throw err
    if (!quotationId) return { cart: null, gone: true }
    try {
      return { cart: await read(undefined), gone: true }
    } catch (second) {
      if (!isQuotationGone(second)) throw second
      return { cart: null, gone: true }
    }
  }
}

type Lines = { items?: Array<{ name?: string; item_code: string; amount?: number }> }

const sum = (items: Array<{ amount?: number }>) =>
  items.reduce((total, item) => total + (Number(item.amount) || 0), 0)

/** Totals worked out in the browser. GST is unknown until the server prices them. */
export const localCartTotals = (items: Array<{ amount?: number }>) => {
  const total = sum(items)
  return { total, grand_total: total, total_taxes_and_charges: 0, tax_pending: true }
}

/** What survives when the quotation is gone: unsaved changes, as new lines. */
export const keepUnsavedLines = <T extends Lines>(
  cart: T | null,
  touchedCodes: Set<string>
): T | null => {
  const items = (cart?.items || [])
    .filter((line) => touchedCodes.has(normalizeItemCode(line.item_code)))
    .map((line) => ({ ...line, name: `optimistic-${line.item_code}` }))
  if (!cart || !items.length) return null
  return { ...cart, name: "optimistic-pending", items, ...localCartTotals(items) }
}

type Totals = {
  total?: number
  grand_total?: number
  total_taxes_and_charges?: number
  tax_pending?: boolean
}

/** Summary figures that always add up. `gst` is null while it is not known. */
export const cartSummary = (
  cart: (Totals & { items?: Array<{ amount?: number }> }) | null,
  pendingMoveTotal: number
): { subtotal: number; gst: number | null; total: number } => {
  const subtotal = (cart?.total ?? sum(cart?.items || [])) + pendingMoveTotal
  if (cart?.tax_pending || pendingMoveTotal > 0) {
    return { subtotal, gst: null, total: subtotal }
  }
  const gst =
    cart?.total_taxes_and_charges ??
    Math.max(0, (cart?.grand_total ?? subtotal) - subtotal)
  return { subtotal, gst, total: cart?.grand_total ?? subtotal + gst }
}

/** Delete lines one by one and count those the server refused. */
export const deleteCartLines = async (
  lineIds: string[],
  deleteLine: (lineId: string) => Promise<unknown>
): Promise<number> => {
  let failed = 0
  for (const id of lineIds) {
    try {
      await deleteLine(id)
    } catch (err) {
      // A line of a quotation that no longer exists is already gone.
      if (!isQuotationGone(err)) {
        failed += 1
        console.warn("[Cart] Could not delete a line:", err)
      }
    }
  }
  return failed
}
