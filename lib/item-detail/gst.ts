/** GST ex/inc display helpers for Item Detail (Design 1 bind() behaviour). */

export type GstMode = "ex" | "inc"

/**
 * Resolve GST rate from item detail payload.
 * TODO(api): confirm which field carries the customer tax rate on get_item_details.
 * We accept common aliases and return 0 when unknown (toggle stays hidden).
 */
export const resolveGstRate = (product: Record<string, unknown> | null | undefined): number => {
  if (!product) return 0
  const candidates = [
    product.gst_rate,
    product.tax_rate,
    product.gst,
    (product as { taxes?: { rate?: unknown }[] }).taxes?.[0]?.rate,
  ]
  for (const raw of candidates) {
    const n = Number(raw)
    if (!Number.isFinite(n) || n < 0) continue
    // Support both 0.1 and 10 (%) forms
    return n > 1 ? n / 100 : n
  }
  return 0
}

export const applyGstToAmount = (exAmount: number, gstRate: number, mode: GstMode): number => {
  if (!Number.isFinite(exAmount)) return 0
  if (mode !== "inc" || !Number.isFinite(gstRate) || gstRate <= 0) return exAmount
  return exAmount * (1 + gstRate)
}

export const gstAmountOf = (exAmount: number, gstRate: number): number => {
  if (!Number.isFinite(exAmount) || !Number.isFinite(gstRate) || gstRate <= 0) return 0
  return exAmount * gstRate
}
