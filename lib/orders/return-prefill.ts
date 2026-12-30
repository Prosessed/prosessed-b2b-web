import { clampQuantity } from "./quantity"

export type ReturnPrefillLine = {
  item_code: string
  item_name: string
  quantity: number
  orderedQty: number
  uom: string
}

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" ? (value as Record<string, unknown>) : null

const text = (value: unknown): string => String(value ?? "").trim()

/** Turn a `get_order_details` message into return-form lines. */
export const buildReturnPrefill = (detail: unknown) => {
  const order = asRecord(detail)
  const rows = Array.isArray(order?.order_items)
    ? order.order_items
    : Array.isArray(order?.items)
      ? order.items
      : []

  const byCode = new Map<string, ReturnPrefillLine>()
  for (const raw of rows) {
    const row = asRecord(raw)
    const code = text(row?.item_code)
    if (!row || !code) continue
    const qty = Number(row.qty ?? row.quantity ?? 1)
    const uom = text(row.uom) || text(row.stock_uom) || "Nos"
    const existing = byCode.get(code)
    if (existing) {
      // Paid and free rows of one item share a form line; a different unit is not added up.
      if (existing.uom === uom) {
        existing.orderedQty = clampQuantity(existing.orderedQty + qty)
        existing.quantity = existing.orderedQty
      }
      continue
    }
    const orderedQty = clampQuantity(qty)
    byCode.set(code, {
      item_code: code,
      item_name: text(row.item_name) || code,
      quantity: orderedQty,
      orderedQty,
      uom,
    })
  }

  const invoices = Array.isArray(order?.invoices) ? order.invoices : []
  const invoice = invoices.length === 1 ? asRecord(invoices[0]) : null

  return {
    lines: [...byCode.values()],
    invoiceNo: text(invoice?.name ?? invoice?.invoice_id ?? invoice?.invoice_name),
  }
}
