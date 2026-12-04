import { formatPrice } from "@/lib/utils/currency"

export type CustomerPriceMarginInfo = {
  price_margin?: number | null
  is_custom_price?: number | null
} | null | undefined

export type PriceDisplay =
  | { kind: "hidden" }
  | { kind: "single"; label: string }
  | { kind: "range"; minLabel: string; maxLabel: string }

export type QuantityPricingTier = {
  min_qty: number
  rate: number
}

export type QuantityPricingUomRow = {
  uom: string
  base_rate: number
  tiers: QuantityPricingTier[]
}

export type QuantityPricing = {
  enabled?: boolean | number | string | null
  pricing_mode?: string | null
  uoms?: QuantityPricingUomRow[] | null
}

export type ResolvedQuantityPrice = {
  enabled: boolean
  sellPrice: number
  baseRate: number
  showStrikethrough: boolean
  tiers: QuantityPricingTier[]
  pricingMode: string | null
}

export function getPriceDisplay(params: {
  basePrice: number
  currency?: string | null
  marginInfo?: CustomerPriceMarginInfo
}): PriceDisplay {
  const base = Number(params.basePrice)
  // Temporarily unused while custom-price rules are disabled:
  // const flagRaw = params.marginInfo?.is_custom_price
  // const flag = flagRaw == null ? null : Number(flagRaw)
  // const margin = Number(params.marginInfo?.price_margin ?? 0)

  // Temporarily disabled: is_custom_price = 0 used to hide price ("Price on Request")
  // if (flag === 0) return { kind: "hidden" }

  // Temporarily disabled: is_custom_price = 1 used to show base +/- margin as range
  // if (flag === 1) {
  //   if (!Number.isFinite(base) || base <= 0) return { kind: "hidden" }
  //   if (!Number.isFinite(margin) || margin <= 0) {
  //     return { kind: "single", label: formatPrice(base, params.currency) }
  //   }
  //   const min = Math.max(0, base - margin)
  //   const max = base + margin
  //   return {
  //     kind: "range",
  //     minLabel: formatPrice(min, params.currency),
  //     maxLabel: formatPrice(max, params.currency),
  //   }
  // }

  // Always show base normally for now (ignores is_custom_price / price_margin)
  // Temporarily disabled: do not return "hidden" (UI showed "Price on Request")
  // if (!Number.isFinite(base) || base <= 0) return { kind: "hidden" }
  if (!Number.isFinite(base) || base <= 0) {
    return { kind: "single", label: formatPrice(0, params.currency) }
  }
  return { kind: "single", label: formatPrice(base, params.currency) }
}

export const isQuantityPricingEnabled = (
  quantityPricing: QuantityPricing | null | undefined
): boolean => {
  if (!quantityPricing) return false
  const flag = quantityPricing.enabled
  return flag === true || flag === 1 || flag === "1" || flag === "true"
}

export const normalizeUomKey = (uom: string | null | undefined): string =>
  String(uom || "").trim().toLowerCase()

export const sortTiersAscending = (
  tiers: QuantityPricingTier[] | null | undefined
): QuantityPricingTier[] => {
  if (!Array.isArray(tiers) || tiers.length === 0) return []
  return [...tiers]
    .map((tier) => ({
      min_qty: Number(tier?.min_qty),
      rate: Number(tier?.rate),
    }))
    .filter((tier) => Number.isFinite(tier.min_qty) && Number.isFinite(tier.rate))
    .sort((a, b) => a.min_qty - b.min_qty)
}

export const getQuantityPricingRow = (
  quantityPricing: QuantityPricing | null | undefined,
  selectedUom: string | null | undefined
): QuantityPricingUomRow | null => {
  if (!isQuantityPricingEnabled(quantityPricing)) return null
  const rows = Array.isArray(quantityPricing?.uoms) ? quantityPricing.uoms : []
  const key = normalizeUomKey(selectedUom)
  if (rows.length === 0 || !key) return null

  return rows.find((row) => normalizeUomKey(row?.uom) === key) ?? null
}

/** pricing_mode "all_units": whole line uses one rate — highest min_qty where min_qty <= qty. */
export const getTierRate = (
  tiers: QuantityPricingTier[] | null | undefined,
  qty: number,
  fallbackRate = 0
): number => {
  const sorted = sortTiersAscending(tiers)
  if (sorted.length === 0) return fallbackRate

  const normalizedQty = Number.isFinite(qty) ? qty : 0
  // Walk ascending; last eligible wins (= highest min_qty <= qty)
  let matched: number | null = null
  for (const tier of sorted) {
    if (tier.min_qty <= normalizedQty) matched = tier.rate
  }

  return matched == null ? fallbackRate : matched
}

export const resolveQuantityPrice = (params: {
  quantityPricing?: QuantityPricing | null
  selectedUom?: string | null
  qty: number
}): ResolvedQuantityPrice | null => {
  const row = getQuantityPricingRow(params.quantityPricing, params.selectedUom)
  if (!row) return null

  const baseRate = Number(row.base_rate)
  const safeBase = Number.isFinite(baseRate) ? baseRate : 0
  const tiers = sortTiersAscending(row.tiers)
  const sellPrice = getTierRate(tiers, params.qty, safeBase)

  return {
    enabled: true,
    sellPrice,
    baseRate: safeBase,
    showStrikethrough: sellPrice < safeBase && safeBase > 0,
    tiers,
    pricingMode: params.quantityPricing?.pricing_mode
      ? String(params.quantityPricing.pricing_mode)
      : null,
  }
}

export const formatTierRangeLabel = (
  tiers: QuantityPricingTier[],
  index: number
): string => {
  const sorted = sortTiersAscending(tiers)
  const current = Number(sorted[index]?.min_qty)
  if (!Number.isFinite(current)) return ""

  const next = Number(sorted[index + 1]?.min_qty)
  if (Number.isFinite(next) && next > current) {
    const end = next - 1
    return end === current ? `${current}` : `${current}–${end}`
  }
  return `${current}+`
}
