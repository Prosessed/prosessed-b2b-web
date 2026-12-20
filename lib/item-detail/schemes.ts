/**
 * Offer / scheme progress for Item Detail.
 * Maps API pricing-rule payloads into Design 1 offer cards.
 */

export type DealKind = "scheme" | "offer"

export type NormalizedDeal = {
  id: string
  kind: DealKind
  title: string
  description: string
  /** Scheme: buy this many of `unit` */
  buy?: number
  unit?: string
  reward?: string
  /** Order-value offer: min ex-GST cart+line */
  min?: number
  pct?: number
}

export type DealProgress = {
  deal: NormalizedDeal
  relevant: boolean
  applied: boolean
  statusText: string
  pct: number
}

export type PricingRuleDetail = {
  name?: string
  title?: string
  custom_offer_text?: string
  custom_pricing_rule_description?: string
  description?: string
  rule_description?: string
  min_qty?: number | string
  uom?: string
  free_item?: string
  free_qty?: number | string
  same_item?: number | string | boolean
  discount_percentage?: number | string
  discount_amount?: number | string
  min_amt?: number | string
  price_or_product_discount?: string
  rate_or_discount?: string
}

const SCHEME_RE =
  /buy\s+(\d+(?:\.\d+)?)\s+(.+?),\s*get\s+(.+)/i

const asArray = (value: unknown): PricingRuleDetail[] => {
  if (Array.isArray(value)) return value as PricingRuleDetail[]
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>
    for (const key of ["pricing_rule_details", "pricing_rules", "rules", "data", "message"]) {
      const nested = record[key]
      if (Array.isArray(nested)) return nested as PricingRuleDetail[]
    }
  }
  return []
}

/**
 * Collect pricing-rule rows from whatever shape `get_item_details` returns.
 */
export const resolvePricingRuleDetails = (
  product: Record<string, unknown> | null | undefined
): PricingRuleDetail[] => {
  if (!product) return []

  const candidates = [
    product.pricing_rule_details,
    product.pricing_rules,
    product.promotional_schemes,
    product.promotional_scheme_details,
    product.offers,
    product.schemes,
    (product as { item?: Record<string, unknown> }).item?.pricing_rule_details,
    (product as { item?: Record<string, unknown> }).item?.pricing_rules,
  ]

  for (const candidate of candidates) {
    const rows = asArray(candidate)
    if (rows.length > 0) return rows
  }
  return []
}

const textOf = (...values: unknown[]): string => {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim()
  }
  return ""
}

/** Pricing Rule / Promotional Scheme doc names — not shopper-facing offer copy. */
const isPricingDocCode = (value: string, ruleName?: string): boolean => {
  const s = value.trim()
  if (!s) return true
  if (ruleName && s === ruleName.trim()) return true
  if (/^(PR|PS|PROM)[-_]?\d+/i.test(s)) return true
  if (/^[A-Z]{2,5}-\d{3,}$/.test(s)) return true
  if (/^pricing\s*rule\b/i.test(s)) return true
  if (/^promotional\s*scheme\b/i.test(s) && !/\d+\s*\+/.test(s) && !/buy\s+\d+/i.test(s)) {
    return true
  }
  return false
}

const isTruthy = (value: unknown): boolean =>
  value === true || value === 1 || value === "1" || value === "Yes"

/** Blank / generic UOM on Pricing Rule → matches whatever the buyer selected. */
export const unitMatchesSelected = (
  dealUnit: string | null | undefined,
  selectedUom: string | null | undefined
): boolean => {
  const deal = String(dealUnit || "").trim().toLowerCase()
  const selected = String(selectedUom || "").trim().toLowerCase()
  if (!deal || deal === "unit" || deal === "nos" || deal === "u") return true
  if (!selected) return true
  return deal === selected
}

/** Dedupe rule rows by name/title (item details often returns only the winning rule). */
export const mergePricingRuleDetails = (
  ...groups: Array<PricingRuleDetail[] | null | undefined>
): PricingRuleDetail[] => {
  const byId = new Map<string, PricingRuleDetail>()
  for (const group of groups) {
    if (!Array.isArray(group)) continue
    for (const row of group) {
      if (!row || typeof row !== "object") continue
      const id = String(row.name || row.title || "").trim()
      if (!id) continue
      if (!byId.has(id)) byId.set(id, row)
    }
  }
  return [...byId.values()]
}

/** Parse free-text / ERP rule rows into structured deals. */
export const normalizePricingRules = (
  rules: PricingRuleDetail[] | null | undefined
): NormalizedDeal[] => {
  if (!Array.isArray(rules) || rules.length === 0) return []

  return rules
    .map((rule, idx): NormalizedDeal | null => {
      const id = String(rule.name || rule.title || `deal-${idx}`)
      const ruleName = String(rule.name || "").trim()
      // Prefer human offer copy — never lead with the ERP document name/code
      const humanTitle = textOf(
        rule.custom_offer_text,
        rule.title && !isPricingDocCode(String(rule.title), ruleName)
          ? rule.title
          : ""
      )
      const humanDescription = textOf(
        rule.custom_pricing_rule_description,
        rule.rule_description,
        rule.description
      )
      const title = humanTitle
      const description = humanDescription || humanTitle
      const blob = `${title} ${description}`.trim()

      const schemeMatch = blob.match(SCHEME_RE)
      if (schemeMatch) {
        return {
          id,
          kind: "scheme" as const,
          title: title || "Scheme",
          description: description || blob,
          buy: Number(schemeMatch[1]),
          unit: schemeMatch[2].trim(),
          reward: schemeMatch[3].trim(),
        }
      }

      const minQty = Number(rule.min_qty)
      const freeQty = Number(rule.free_qty)
      const minAmt = Number(rule.min_amt)
      const pct = Number(rule.discount_percentage)
      const amountOff = Number(rule.discount_amount)
      const discountKind = String(rule.price_or_product_discount || "")
      const isProductDiscount =
        isTruthy(rule.same_item) ||
        Boolean(rule.free_item) ||
        (Number.isFinite(freeQty) && freeQty > 0) ||
        /product/i.test(discountKind)
      const isPriceDiscount =
        /price/i.test(discountKind) ||
        (Number.isFinite(pct) && pct > 0) ||
        (Number.isFinite(amountOff) && amountOff > 0)

      // Product / free-item schemes only — do not treat Price discounts as BOGO.
      if (Number.isFinite(minQty) && minQty > 0 && isProductDiscount) {
        const unit = String(rule.uom || "").trim() || "Unit"
        const freeItem = String(rule.free_item || "").trim()
        const reward =
          Number.isFinite(freeQty) && freeQty > 0
            ? `${freeQty} free`
            : freeItem && !isPricingDocCode(freeItem, ruleName)
              ? freeItem
              : description || "reward"
        return {
          id,
          kind: "scheme" as const,
          title: title || "Scheme",
          description:
            description ||
            `Buy ${minQty} ${unit}, get ${reward}`,
          buy: minQty,
          unit,
          reward,
        }
      }

      if (Number.isFinite(minAmt) && minAmt > 0 && isPriceDiscount) {
        const desc =
          description ||
          (Number.isFinite(pct) && pct > 0
            ? `${pct}% off orders above $${minAmt}`
            : Number.isFinite(amountOff) && amountOff > 0
              ? `$${amountOff} off orders above $${minAmt}`
              : "")
        if (!desc) return null
        return {
          id,
          kind: "offer" as const,
          title: title || "Offer",
          description: desc,
          min: minAmt,
          pct: Number.isFinite(pct) ? pct : undefined,
        }
      }

      // Qty-threshold price discount (e.g. $5 off from 2 Kg).
      if (
        isPriceDiscount &&
        Number.isFinite(minQty) &&
        minQty > 0 &&
        ((Number.isFinite(pct) && pct > 0) ||
          (Number.isFinite(amountOff) && amountOff > 0))
      ) {
        const unit = String(rule.uom || "").trim() || "Unit"
        const desc =
          description ||
          (Number.isFinite(pct) && pct > 0
            ? `${pct}% off from ${minQty} ${unit}`
            : `$${amountOff} off from ${minQty} ${unit}`)
        return {
          id,
          kind: "offer" as const,
          title: title || "Offer",
          description: desc,
          buy: minQty,
          unit,
          pct: Number.isFinite(pct) && pct > 0 ? pct : undefined,
        }
      }

      if (Number.isFinite(pct) && pct > 0) {
        return {
          id,
          kind: "offer" as const,
          title: title || "Offer",
          description: description || `${pct}% off`,
          pct,
          // No min qty/amt → treat as item-level; apply as soon as qty > 0.
          buy: Number.isFinite(minQty) && minQty > 0 ? minQty : 1,
          unit: String(rule.uom || "").trim() || "Unit",
        }
      }

      if (Number.isFinite(amountOff) && amountOff > 0) {
        return {
          id,
          kind: "offer" as const,
          title: title || "Offer",
          description: description || `$${amountOff} off`,
          buy: Number.isFinite(minQty) && minQty > 0 ? minQty : 1,
          unit: String(rule.uom || "").trim() || "Unit",
        }
      }

      // Do not surface bare Pricing Rule / Promotional Scheme codes as extra offers
      return null
    })
    .filter(
      (d): d is NormalizedDeal =>
        d !== null && Boolean(d.title || d.description)
    )
}

export const evaluateDealProgress = (params: {
  deals: NormalizedDeal[]
  selectedUom: string | null | undefined
  qty: number
  /** cart ex-GST + current line ex-GST */
  orderValueEx: number
}): DealProgress[] => {
  const qty = Math.max(0, Number(params.qty) || 0)
  const after = Math.max(0, Number(params.orderValueEx) || 0)

  return params.deals.map((d) => {
    if (d.kind === "scheme" && d.buy && d.unit) {
      const mine = unitMatchesSelected(d.unit, params.selectedUom)
      const free = mine ? Math.floor(qty / d.buy) : 0
      const rem = mine ? qty % d.buy : 0
      const applied = free > 0
      const pct = !mine ? 0 : applied && !rem ? 100 : (rem / d.buy) * 100
      return {
        deal: d,
        relevant: mine,
        applied,
        pct,
        statusText: applied
          ? "✓ Applied"
          : mine
            ? `Add ${d.buy - rem} more to apply`
            : `On ${d.unit}`,
      }
    }

    // Qty-threshold price offer (min_qty on Pricing Rule).
    if (d.kind === "offer" && d.buy && d.unit) {
      const mine = unitMatchesSelected(d.unit, params.selectedUom)
      const applied = mine && qty >= d.buy
      const rem = mine ? Math.max(0, d.buy - qty) : d.buy
      return {
        deal: d,
        relevant: mine,
        applied,
        pct: !mine ? 0 : Math.min(100, (qty / d.buy) * 100),
        statusText: applied
          ? "✓ Applied"
          : mine
            ? `Add ${rem} more to apply`
            : `On ${d.unit}`,
      }
    }

    if (d.kind === "offer" && d.min != null) {
      const applied = after >= d.min
      return {
        deal: d,
        relevant: true,
        applied,
        pct: Math.min(100, (after / d.min) * 100),
        statusText: applied ? "✓ Applied" : "Applies on order value",
      }
    }

    return {
      deal: d,
      relevant: true,
      applied: false,
      pct: 0,
      statusText: "",
    }
  })
}
