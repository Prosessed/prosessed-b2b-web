/** GST ex/inc display helpers for Item Detail (Design 1 bind() behaviour). */

export type GstMode = "ex" | "inc"

const parseRate = (raw: unknown): number | null => {
  if (raw == null || raw === "") return null
  const n = Number(raw)
  return Number.isFinite(n) && n >= 0 ? n : null
}

/** First rate of an ERPNext `item_tax_rate` map (object or JSON string). */
const firstItemTaxRate = (raw: unknown): number | null => {
  if (typeof raw === "string" && raw.trim().startsWith("{")) {
    try {
      return firstItemTaxRate(JSON.parse(raw))
    } catch {
      return null
    }
  }
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    for (const value of Object.values(raw as Record<string, unknown>)) {
      const rate = parseRate(value)
      if (rate != null) return rate
    }
    return null
  }
  return parseRate(raw)
}

/**
 * Tax percentage of an item from its detail payload, or null when unknown.
 * Shared by the GST toggle and the product details table.
 * TODO(api): only the first account of a multi-account tax template is read.
 */
export const resolveGstPercent = (
  product: Record<string, unknown> | null | undefined
): number | null => {
  if (!product) return null
  const candidates = [
    firstItemTaxRate(product.item_tax_rate),
    parseRate(product.gst_rate),
    parseRate(product.tax_rate),
    parseRate(product.gst),
    parseRate((product as { taxes?: { rate?: unknown }[] }).taxes?.[0]?.rate),
  ]
  for (const n of candidates) {
    if (n == null) continue
    // Support both 0.1 and 10 (%) forms
    return n > 0 && n < 1 ? n * 100 : n
  }
  const template = String(product.item_tax_template ?? "").toLowerCase()
  if (template.includes("gst free")) return 0
  if (template.includes("australia gst")) return 10
  return null
}

/** GST rate as a fraction; 0 when unknown (the toggle stays hidden). */
export const resolveGstRate = (product: Record<string, unknown> | null | undefined): number =>
  (resolveGstPercent(product) ?? 0) / 100

export const applyGstToAmount = (exAmount: number, gstRate: number, mode: GstMode): number => {
  if (!Number.isFinite(exAmount)) return 0
  if (mode !== "inc" || !Number.isFinite(gstRate) || gstRate <= 0) return exAmount
  return exAmount * (1 + gstRate)
}

export const gstAmountOf = (exAmount: number, gstRate: number): number => {
  if (!Number.isFinite(exAmount) || !Number.isFinite(gstRate) || gstRate <= 0) return 0
  return exAmount * gstRate
}
