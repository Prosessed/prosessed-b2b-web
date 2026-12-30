import { getFirstImageUrl } from "@/lib/utils/image-url"
import { toPlainText } from "@/lib/utils/html"
import { parseTags } from "@/lib/utils/tags"
import {
  normalizePricingRules,
  resolvePricingRuleDetails,
} from "@/lib/item-detail/schemes"
import type {
  CatalogBrandCount,
  CatalogFilters,
  CatalogProduct,
  CatalogScheme,
} from "./all-products-types"
import { tagsEqual } from "./all-products-url"

const SCHEME_RE = /(\d+)\s*\+\s*(\d+)/
const BUY_GET_RE = /buy\s+(\d+)\s*(?:\w+\s+)?(?:get|&\s*get)\s+(\d+)/i
const SCHEME_IN_TEXT = /(\d+)\s*\+\s*(\d+)/
const TOP_SELLER_TAG_RE = /top\s*sell|best\s*sell|best\s*seller|bestseller/i
const OFFER_TAG_RE = /offer(ed)?(\s*item)?|free\s*item|gift/i

const isTruthyFlag = (v: unknown): boolean =>
  v === true || v === 1 || v === "1" || v === "Yes" || v === "yes"

const normalizeTagsField = (raw: unknown): string | undefined => {
  if (typeof raw === "string" && raw.trim()) return raw
  if (Array.isArray(raw)) {
    const joined = raw
      .map((entry) => {
        if (typeof entry === "string") return entry.trim()
        if (entry && typeof entry === "object") {
          const rec = entry as Record<string, unknown>
          return String(rec.tag ?? rec.name ?? rec.label ?? "").trim()
        }
        return ""
      })
      .filter(Boolean)
      .join(",")
    return joined || undefined
  }
  return undefined
}

/** Parse scheme pairs from tags like "5+1", "10+1/ 20+3", "Buy 10 get 1". */
const parseSchemesFromTags = (tagsStr: string | undefined): CatalogScheme[] => {
  const out: CatalogScheme[] = []
  for (const t of parseTags(tagsStr)) {
    const buyGet = t.match(BUY_GET_RE)
    if (buyGet) {
      out.push({ buy: Number(buyGet[1]), free: Number(buyGet[2]) })
      continue
    }
    // Support combined labels: "10+1/ 20+3"
    const chunks = t.split(/\s*\/\s*/)
    let found = false
    for (const chunk of chunks) {
      const m = chunk.match(SCHEME_RE)
      if (!m) continue
      out.push({ buy: Number(m[1]), free: Number(m[2]) })
      found = true
    }
    if (found) continue
  }
  return out
}

/** ERP Pricing Rule / Promotional Scheme document names — not shopper-facing tags. */
const isPricingDocCodeTag = (t: string): boolean => {
  const s = t.trim()
  if (!s) return true
  if (/^(PR|PS|PROM)[-_]?\d+/i.test(s)) return true
  if (/^[A-Z]{2,5}-\d{3,}$/.test(s)) return true
  if (/^pricing\s*rule\b/i.test(s)) return true
  if (/^promotional\s*scheme\b/i.test(s) && !SCHEME_RE.test(s) && !BUY_GET_RE.test(s)) {
    return true
  }
  return false
}

/** Tags that are not scheme pairs — shown as image ribbons (e.g. Hot Deals). */
const nonSchemeImageTags = (
  tagList: string[],
  schemes: CatalogScheme[]
): string[] => {
  const schemeLabels = new Set(
    schemes.map((s) => `${s.buy}+${s.free}`.toLowerCase())
  )
  return tagList.filter((t) => {
    if (BUY_GET_RE.test(t)) return false
    if (SCHEME_RE.test(t) && t.includes("/")) return false
    if (SCHEME_RE.test(t) && schemeLabels.has(t.replace(/\s+/g, "").toLowerCase())) {
      return false
    }
    // Skip pure N+M that we already turned into schemes
    const onlyScheme = t.trim().match(/^(\d+)\s*\+\s*(\d+)$/)
    if (onlyScheme) return false
    // Top-seller / offered-item are separate badges on the card
    if (TOP_SELLER_TAG_RE.test(t)) return false
    if (OFFER_TAG_RE.test(t)) return false
    // Hide raw Pricing Rule / Promotional Scheme codes next to real offers
    if (isPricingDocCodeTag(t)) return false
    return true
  })
}

const parseSchemesFromApi = (raw: unknown): CatalogScheme[] => {
  if (!Array.isArray(raw)) return []
  const out: CatalogScheme[] = []
  for (const row of raw) {
    if (!row || typeof row !== "object") continue
    const r = row as Record<string, unknown>
    const buy = Number(r.buy ?? r.min_qty ?? r.qty ?? r.n)
    const free = Number(r.free ?? r.get ?? r.reward_qty ?? r.free_qty ?? r.m)
    if (Number.isFinite(buy) && buy > 0 && Number.isFinite(free) && free > 0) {
      out.push({ buy, free })
    }
  }
  return out
}

const dedupeSchemes = (schemes: CatalogScheme[]): CatalogScheme[] => {
  const seen = new Set<string>()
  const out: CatalogScheme[] = []
  for (const s of schemes) {
    const key = `${s.buy}+${s.free}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(s)
  }
  return out
}

const daysSince = (iso: string | null | undefined): number | null => {
  if (!iso) return null
  const t = Date.parse(iso)
  if (!Number.isFinite(t)) return null
  return Math.floor((Date.now() - t) / (24 * 60 * 60 * 1000))
}

const isSameAsItem = (raw: any, candidate: string): boolean => {
  const self = [
    raw?.item_code,
    raw?.item_name,
    raw?.name,
    raw?.item_name_in_cart,
  ]
    .map((v) => String(v || "").trim().toLowerCase())
    .filter(Boolean)
  const key = candidate.trim().toLowerCase()
  return self.some((s) => s === key)
}

/**
 * Different free/gift SKU name for the ostrip title + "Items with an offered item" filter.
 * Same-item BOGO is handled via schemes[] (flag); the card still shows ostrip for those.
 */
const pickOfferedItem = (raw: any): string | undefined => {
  // Prefer human names; bare item/rule codes become a generic label later
  const named = [
    raw?.offered_item_name,
    raw?.offeredItemName,
    raw?.free_item_name,
    raw?.offered_item,
    raw?.offer_item,
    raw?.gift_item,
    raw?.complimentary_item,
  ]
  for (const v of named) {
    if (typeof v !== "string" || !v.trim()) continue
    if (isTruthyFlag(raw?.same_item) && isSameAsItem(raw, v)) continue
    if (isSameAsItem(raw, v)) continue
    if (isPricingDocCodeTag(v)) continue
    return v.trim()
  }

  const codeLike = [raw?.free_item, raw?.free_item_code]
  for (const v of codeLike) {
    if (typeof v !== "string" || !v.trim()) continue
    if (isTruthyFlag(raw?.same_item) && isSameAsItem(raw, v)) continue
    if (isSameAsItem(raw, v)) continue
    // Keep a real free SKU code as the offered name; drop PR/PS doc codes
    if (isPricingDocCodeTag(v)) continue
    return v.trim()
  }

  const rules = resolvePricingRuleDetails(raw)
  for (const rule of rules) {
    if (isTruthyFlag(rule.same_item)) continue
    const freeName = String(rule.free_item || "").trim()
    if (!freeName) continue
    if (isSameAsItem(raw, freeName)) continue
    if (isPricingDocCodeTag(freeName)) continue
    return freeName
  }

  // Offer copy like "Free with …" / "Get Amul Butter free"
  for (const rule of rules) {
    if (isTruthyFlag(rule.same_item)) continue
    const blob = `${rule.custom_offer_text || ""} ${rule.custom_pricing_rule_description || ""} ${rule.title || ""}`
    const m = blob.match(
      /(?:get|free)\s+([A-Za-z0-9][\w\s\-/%&'.]{2,40?}?)(?:\s+free)?(?:\s*$|\s*[,;.])/i
    )
    if (m?.[1] && !/^\d+$/.test(m[1].trim()) && !isSameAsItem(raw, m[1])) {
      return m[1].trim()
    }
  }
  return undefined
}

/** Explicit calendar-month sold fields only (safe for “sold last month” copy). */
const pickExplicitLastMonthSold = (raw: any): number | null => {
  if (!raw || typeof raw !== "object") return null
  const nested = raw.sales || raw.stats || raw.metrics || raw.message || null
  const candidates = [
    raw.sold_last_month,
    raw.soldLastMonth,
    raw.qty_sold_last_month,
    raw.last_month_sold,
    raw.monthly_sold,
    raw.sales_last_month,
    raw.last_month_sales,
    raw.custom_sold_last_month,
    raw.sold_in_last_month,
    raw.quantity_sold_last_month,
    nested?.sold_last_month,
    nested?.qty_sold_last_month,
    nested?.last_month_sold,
  ]
  for (const v of candidates) {
    if (v == null || v === "") continue
    const n = Number(v)
    if (!Number.isFinite(n) || n <= 0) continue
    return n
  }
  return null
}

/**
 * Sold qty for catalogue cards — previous calendar month via sales invoice only.
 * Do not use purchase_count / stock qty / lifetime totals.
 */
const pickSoldLastMonth = (raw: any): number | null => pickExplicitLastMonthSold(raw)

const pickSoldIsLastMonth = (raw: any): boolean =>
  pickExplicitLastMonthSold(raw) != null

/** `get_all_items_card_v3` last-6-month sold qty. Ignore stock qty and sort keys. */
const pickSixMonthSold = (raw: any): number | null => {
  if (!raw || typeof raw !== "object") return null
  if (raw.qty_sold_6_months == null || raw.qty_sold_6_months === "") return null
  const qty = Number(raw.qty_sold_6_months)
  if (!Number.isFinite(qty) || qty <= 0) return null
  return qty
}

const schemesFromPricingRules = (raw: any): CatalogScheme[] => {
  const out: CatalogScheme[] = []
  const rules = resolvePricingRuleDetails(raw)
  for (const rule of rules) {
    const minQty = Number(rule.min_qty)
    const freeQty = Number(rule.free_qty)
    const same = isTruthyFlag(rule.same_item)
    if (Number.isFinite(minQty) && minQty > 0 && same && Number.isFinite(freeQty) && freeQty > 0) {
      out.push({ buy: minQty, free: freeQty })
      continue
    }
    const blob = `${rule.custom_offer_text || ""} ${rule.custom_pricing_rule_description || ""}`
    const m = blob.match(SCHEME_IN_TEXT)
    if (m) out.push({ buy: Number(m[1]), free: Number(m[2]) })
  }

  for (const deal of normalizePricingRules(rules)) {
    if (deal.kind !== "scheme" || deal.buy == null) continue
    const freeMatch = String(deal.reward || "").match(/(\d+)/)
    const free = freeMatch ? Number(freeMatch[1]) : 1
    if (deal.buy > 0 && free > 0) out.push({ buy: deal.buy, free })
  }
  return out
}

/** Coerce API price values (number, numeric string, or { rate/price/amount }). */
const coercePrice = (v: unknown): number => {
  if (v == null || v === "") return NaN
  if (typeof v === "number") return v
  if (typeof v === "string") {
    const cleaned = v.replace(/[^0-9.-]/g, "")
    return cleaned ? Number(cleaned) : NaN
  }
  if (typeof v === "object") {
    const o = v as Record<string, unknown>
    return coercePrice(o.rate ?? o.price ?? o.price_list_rate ?? o.amount ?? o.value)
  }
  return Number(v)
}

/** First positive numeric price from common list / tagged / most-bought fields. */
const pickPositivePrice = (...candidates: unknown[]): number => {
  for (const v of candidates) {
    const n = coercePrice(v)
    if (Number.isFinite(n) && n > 0) return n
  }
  return 0
}

/** Prefer default sales UOM row, then any UOM with a price. */
const pickUomPriceRow = (raw: any): Record<string, unknown> | null => {
  const uoms = Array.isArray(raw?.uoms) ? raw.uoms : []
  if (uoms.length === 0) return null
  const preferred = String(
    raw?.default_sales_uom || raw?.uom || raw?.stock_uom || ""
  )
    .trim()
    .toLowerCase()
  const match = preferred
    ? uoms.find(
        (u: any) => String(u?.uom || "").trim().toLowerCase() === preferred
      )
    : null
  const ordered = match ? [match, ...uoms.filter((u: any) => u !== match)] : uoms
  for (const row of ordered) {
    if (
      pickPositivePrice(
        row?.rate,
        row?.price_list_rate,
        row?.price,
        row?.standard_rate
      ) > 0
    ) {
      return row as Record<string, unknown>
    }
  }
  return (ordered[0] as Record<string, unknown>) || null
}

/**
 * Map a raw list/search API item into CatalogProduct.
 */
export const adaptCatalogProduct = (raw: any): CatalogProduct => {
  const id = String(raw?.item_code ?? raw?.name ?? raw?.id ?? "")
  const name = toPlainText(String(raw?.item_name ?? raw?.item_name_in_cart ?? raw?.name ?? id))
  const uomRow = pickUomPriceRow(raw)

  // Customer selling (rate). List/UOM rate is fallback for display only.
  const selling = pickPositivePrice(
    raw?.rate,
    raw?.price,
    raw?.net_rate,
    raw?.customer_rate,
    raw?.customer_price,
    uomRow?.rate,
    uomRow?.price
  )
  // Card API usually has price_list_rate only (no top-level `rate`)
  const listSelling = pickPositivePrice(
    raw?.price_list_rate,
    uomRow?.price_list_rate
  )
  const effectiveSelling = selling > 0 ? selling : listSelling
  // Standard selling for strike — list_price_rate / MRP (not the same as selling)
  let standard = pickPositivePrice(
    uomRow?.list_price_rate,
    raw?.list_price_rate,
    raw?.standard_selling_rate,
    raw?.standard_selling_price,
    raw?.standard_rate,
    raw?.mrp,
    raw?.max_retail_price,
    uomRow?.standard_rate,
    raw?.quantity_pricing?.uoms?.[0]?.base_rate
  )
  const price = effectiveSelling

  const explicitDisc = Number(
    raw?.discount_percentage ??
      raw?.discountPercent ??
      raw?.off ??
      uomRow?.discount_percentage
  )
  const hasExplicitDisc =
    Number.isFinite(explicitDisc) && explicitDisc > 0 && explicitDisc < 100

  // Approved UI: strike + % OFF only when selling < standard
  let showDiscount = effectiveSelling > 0 && standard > effectiveSelling
  if (!showDiscount && effectiveSelling > 0 && hasExplicitDisc) {
    const derived = effectiveSelling / (1 - explicitDisc / 100)
    if (Number.isFinite(derived) && derived > effectiveSelling) {
      standard = derived
      showDiscount = true
    }
  }

  const mrp = showDiscount ? standard : undefined
  const discountFromTag = (() => {
    for (const t of parseTags(
      normalizeTagsField(raw?.tags ?? raw?.item_tags ?? raw?.tag_list ?? raw?.tag)
    )) {
      const m = t.match(/(\d+)\s*%\s*off/i)
      if (!m) continue
      const n = Number(m[1])
      if (Number.isFinite(n) && n > 0 && n < 100) return Math.round(n)
    }
    return undefined
  })()
  const hasDiscountFlag = isTruthyFlag(raw?.has_discount ?? raw?.hasDiscount)
  const discountPercent = showDiscount
    ? hasExplicitDisc
      ? Math.round(explicitDisc)
      : Math.max(1, Math.round((1 - price / standard) * 100))
    : discountFromTag

  const unit = String(
    (uomRow?.uom as string | undefined) ||
      raw?.default_sales_uom ||
      raw?.uom ||
      raw?.stock_uom ||
      "Carton"
  )

  const tagsField = normalizeTagsField(
    raw?.tags ?? raw?.item_tags ?? raw?.tag_list ?? raw?.tag
  )
  const tagList = parseTags(tagsField)

  const schemes = dedupeSchemes([
    ...parseSchemesFromApi(raw?.schemes ?? raw?.promotional_schemes),
    ...parseSchemesFromTags(tagsField),
    ...schemesFromPricingRules(raw),
  ])

  const imageTags = nonSchemeImageTags(tagList, schemes)

  // Boolean flags some list APIs expose
  const hasSchemeFlag = isTruthyFlag(raw?.has_scheme ?? raw?.hasScheme ?? raw?.with_scheme)
  const hasOfferFlag = isTruthyFlag(raw?.has_offer ?? raw?.hasOffer ?? raw?.with_offer)
  const schemeIds = raw?.promotional_scheme_ids
  const hasPromoSchemeIds = Array.isArray(schemeIds) && schemeIds.length > 0

  let offeredItemName = pickOfferedItem(raw)
  if (!offeredItemName && hasOfferFlag) {
    offeredItemName = "Offered item"
  }
  if (!offeredItemName) {
    const offerTag = tagList.find((t) => OFFER_TAG_RE.test(t))
    if (offerTag) offeredItemName = "Offered item"
  }
  // Pricing rules: free qty of a different product without a resolved name
  if (!offeredItemName) {
    const rules = resolvePricingRuleDetails(raw)
    const otherFree = rules.some(
      (rule) =>
        !isTruthyFlag(rule.same_item) &&
        Number(rule.free_qty) > 0 &&
        Boolean(rule.free_item || rule.price_or_product_discount)
    )
    if (otherFree) offeredItemName = "Offered item"
  }

  const hasScheme = schemes.length > 0 || hasSchemeFlag || hasPromoSchemeIds

  const hasTopSellingFlag =
    raw != null &&
    typeof raw === "object" &&
    Object.prototype.hasOwnProperty.call(raw, "is_top_selling")
  // Card v3 marks top sellers itself. A tag must not add the badge to other items.
  const isTopSeller = hasTopSellingFlag
    ? isTruthyFlag(raw.is_top_selling)
    : isTruthyFlag(
        raw?.is_top_seller ?? raw?.isTopSeller ?? raw?.top_seller
      ) || tagList.some((t) => TOP_SELLER_TAG_RE.test(t))

  const soldSixMonths = pickSixMonthSold(raw)
  const soldLastMonth = soldSixMonths ?? pickSoldLastMonth(raw)
  const soldIsLastMonth =
    soldSixMonths != null
      ? false
      : soldLastMonth != null
        ? pickSoldIsLastMonth(raw)
        : undefined
  const soldCaption =
    typeof raw?.soldCaption === "string" && raw.soldCaption.trim()
      ? String(raw.soldCaption).trim()
      : soldSixMonths != null
        ? "sold in 6 months"
        : soldIsLastMonth
          ? "sold last month"
          : undefined

  const addedDate =
    (typeof raw?.arrival_date === "string" && raw.arrival_date) ||
    (typeof raw?.creation === "string" && raw.creation) ||
    (typeof raw?.added_date === "string" && raw.added_date) ||
    (typeof raw?.addedDate === "string" && raw.addedDate) ||
    null

  return {
    id,
    name,
    price,
    mrp,
    discountPercent,
    hasDiscount: Boolean(
      showDiscount || discountPercent != null || hasDiscountFlag
    ),
    unit,
    category: String(raw?.item_group ?? raw?.category ?? ""),
    brand: String(raw?.brand ?? ""),
    imageUrl: getFirstImageUrl(raw?.image ?? raw?.website_image ?? raw?.thumbnail),
    schemes,
    hasScheme,
    offeredItemName,
    isTopSeller,
    soldLastMonth,
    soldIsLastMonth,
    soldCaption,
    addedDate,
    rate: price,
    tags: tagsField,
    tagList,
    imageTags,
  }
}

export const adaptBrandCounts = (brandsData: unknown): CatalogBrandCount[] => {
  if (!Array.isArray(brandsData) || brandsData.length === 0) return []
  return brandsData
    .map((b: any) => {
      if (b && typeof b === "object" && "name" in b && "count" in b) {
        return { name: String(b.name), count: Number(b.count) || 0 }
      }
      const key = Object.keys(b || {})[0]
      return { name: key, count: Number(b?.[key]) || 0 }
    })
    .filter((b) => b.name && b.name !== "None")
    .sort((a, b) => a.name.localeCompare(b.name))
}

/** Unique tags present on items, sorted A→Z (case-insensitive). */
export const collectAvailableTags = (items: CatalogProduct[]): string[] => {
  const byKey = new Map<string, string>()
  for (const item of items) {
    for (const t of item.tagList?.length ? item.tagList : parseTags(item.tags)) {
      if (isPricingDocCodeTag(t)) continue
      if (SCHEME_RE.test(t) || BUY_GET_RE.test(t)) continue
      const key = t.toLowerCase()
      if (!byKey.has(key)) byKey.set(key, t)
    }
  }
  return [...byKey.values()].sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: "base" })
  )
}

export const hasClientCatalogFilters = (
  f: Pick<CatalogFilters, "disc" | "newer" | "tags" | "top" | "sch" | "off">
): boolean =>
  Boolean(f.disc || f.newer || f.tags.length || f.top || f.sch || f.off)

/** True when item carries an N+M / Buy-N-get-M scheme (flags, schemes[], or tags). */
export const productHasScheme = (x: CatalogProduct): boolean => {
  if (x.hasScheme || (x.schemes?.length ?? 0) > 0) return true
  const tags = x.tagList?.length ? x.tagList : parseTags(x.tags)
  for (const t of tags) {
    if (BUY_GET_RE.test(t)) return true
    // Combined labels like "10+1/ 20+3" or plain "10+1"
    if (SCHEME_RE.test(t)) return true
    if (parseSchemesFromTags(t).length > 0) return true
  }
  // Same-item offered strip with scheme copy still counts for the filter
  if (x.offeredItemName && /buy\s+\d+|(\d+)\s*\+\s*(\d+)/i.test(x.offeredItemName)) {
    return true
  }
  return false
}

/** True when item has a free/gift offered product (not only same-item BOGO). */
export const productHasOfferedItem = (x: CatalogProduct): boolean =>
  Boolean(
    (x.offeredItemName && !isPricingDocCodeTag(x.offeredItemName)) ||
      // Listing cards show the offered strip for scheme items even without a free SKU name.
      productHasScheme(x)
  )

/** Client-side pass for filters the list API does not yet accept. */
export const applyClientCatalogFilters = (
  items: CatalogProduct[],
  f: Pick<CatalogFilters, "disc" | "newer" | "tags" | "top" | "sch" | "off">
): CatalogProduct[] => {
  return items.filter((x) => {
    if (f.disc) {
      if (x.discountPercent != null) {
        if (x.discountPercent < f.disc) return false
      } else if (!x.hasDiscount) {
        return false
      }
    }
    if (f.newer) {
      const days = daysSince(x.addedDate)
      // Card listing has no creation date — do not hide every row.
      if (days != null && days > f.newer) return false
    }
    if (f.tags.length) {
      const itemTags = x.tagList?.length ? x.tagList : parseTags(x.tags)
      if (!f.tags.some((sel) => itemTags.some((it) => tagsEqual(it, sel)))) return false
    }
    if (f.top && !x.isTopSeller) return false
    if (f.sch && !productHasScheme(x)) return false
    if (f.off && !productHasOfferedItem(x)) return false
    return true
  })
}

export const sortCatalogClient = (
  items: CatalogProduct[],
  sort: CatalogFilters["sort"]
): CatalogProduct[] => {
  // Unpriced items are not "cheapest": keep them last in both price orders.
  const unpriced = (x: CatalogProduct) => (x.price > 0 ? 0 : 1)
  if (sort === "pa") {
    return [...items].sort((a, b) => unpriced(a) - unpriced(b) || a.price - b.price)
  }
  if (sort === "pd") {
    return [...items].sort((a, b) => unpriced(a) - unpriced(b) || b.price - a.price)
  }
  if (sort === "na") {
    return [...items].sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: "base" })
    )
  }
  return items
}

/**
 * Match HTML prototype: mark ~top 8% by sold-last-month within each category.
 * Preserves items already flagged as top sellers from the API/tags.
 */
export const markTopSellersBySold = (
  items: CatalogProduct[]
): CatalogProduct[] => {
  const withSold = items.filter(
    (x) => x.soldLastMonth != null && Number.isFinite(x.soldLastMonth)
  )
  if (withSold.length === 0) return items

  const byCat = new Map<string, CatalogProduct[]>()
  for (const item of withSold) {
    const key = item.category || "_all"
    const bucket = byCat.get(key)
    if (bucket) bucket.push(item)
    else byCat.set(key, [item])
  }

  const topIds = new Set<string>()
  for (const bucket of byCat.values()) {
    const sorted = [...bucket].sort(
      (a, b) => (b.soldLastMonth || 0) - (a.soldLastMonth || 0)
    )
    const n = Math.max(1, Math.ceil(sorted.length * 0.08))
    for (const row of sorted.slice(0, n)) topIds.add(row.id)
  }

  if (topIds.size === 0) return items
  return items.map((item) =>
    item.isTopSeller || !topIds.has(item.id)
      ? item
      : { ...item, isTopSeller: true }
  )
}

const normalizeLoose = (value: string): string =>
  value.trim().toLowerCase().replace(/\s+/g, " ")

/** Stable map key for item codes (case / whitespace tolerant). */
export const catalogIdKey = (id: string): string => id.trim().toLowerCase()

/**
 * Name key for badge fallback when most-bought / catalogue item_codes differ
 * from the tagged-items feed (e.g. "Burger Holder - Large (dev mirror)").
 */
export const catalogNameKey = (name: string): string =>
  name
    .toLowerCase()
    .replace(/\(dev\s*mirror\)/gi, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()

/** Merge tag lists (preserve first-seen casing). */
const mergeTagLists = (a: string[], b: string[]): string[] => {
  const byKey = new Map<string, string>()
  for (const t of [...a, ...b]) {
    const key = normalizeLoose(t)
    if (!key || byKey.has(key)) continue
    byKey.set(key, t.trim())
  }
  return [...byKey.values()]
}

const badgeScore = (p: CatalogProduct): number =>
  (p.schemes?.length || 0) * 3 +
  (p.tagList?.length || 0) +
  (p.imageTags?.length || 0) +
  (p.offeredItemName ? 2 : 0) +
  (p.hasScheme ? 1 : 0)

type MergeBadgeOptions = {
  /**
   * When true (same item_code only), also merge price / image / unit.
   * Name-based matches must leave these alone so SKUs don't steal each other's photos.
   */
  includeCommerce?: boolean
}

/**
 * Copy badge fields from a richer record onto a list/most-bought row.
 * Price/image only when `includeCommerce` — never borrow another SKU's photo by name.
 */
export const mergeCatalogBadgeFields = (
  base: CatalogProduct,
  richer: CatalogProduct | undefined,
  opts?: MergeBadgeOptions
): CatalogProduct => {
  if (!richer) return base

  const tagList = mergeTagLists(
    base.tagList?.length ? base.tagList : parseTags(base.tags),
    richer.tagList?.length ? richer.tagList : parseTags(richer.tags)
  )
  const tagsField = tagList.join(",") || base.tags || richer.tags
  const schemes = dedupeSchemes([
    ...base.schemes,
    ...richer.schemes,
    ...parseSchemesFromTags(tagsField),
  ])
  const imageTags = nonSchemeImageTags(tagList, schemes)
  const offeredItemName = base.offeredItemName || richer.offeredItemName
  const isTopSeller = base.isTopSeller || richer.isTopSeller
  const hasScheme = schemes.length > 0 || base.hasScheme || richer.hasScheme
  // Name-only badge matches must not borrow another SKU's sold qty
  const soldLastMonth = (() => {
    if (!opts?.includeCommerce) return base.soldLastMonth
    const a = base.soldLastMonth
    const b = richer.soldLastMonth
    if (a != null && b != null) return Math.max(a, b)
    return a != null ? a : b
  })()
  const soldIsLastMonth = (() => {
    if (!opts?.includeCommerce) return base.soldIsLastMonth
    if (soldLastMonth == null) return undefined
    if (base.soldLastMonth === soldLastMonth) return base.soldIsLastMonth
    if (richer.soldLastMonth === soldLastMonth) return richer.soldIsLastMonth
    return Boolean(base.soldIsLastMonth && richer.soldIsLastMonth)
  })()
  const soldCaption =
    soldLastMonth == null
      ? undefined
      : base.soldLastMonth === soldLastMonth && base.soldCaption
        ? base.soldCaption
        : richer.soldLastMonth === soldLastMonth && richer.soldCaption
          ? richer.soldCaption
          : soldIsLastMonth
            ? "sold last month"
            : base.soldCaption || richer.soldCaption

  const next: CatalogProduct = {
    ...base,
    tags: tagsField,
    tagList,
    schemes,
    imageTags,
    hasScheme,
    offeredItemName,
    isTopSeller,
    soldLastMonth,
    soldIsLastMonth,
    soldCaption,
  }

  if (!opts?.includeCommerce) return next

  // Same SKU only — fill missing commerce fields from the other feed
  const price =
    base.price > 0 ? base.price : richer.price > 0 ? richer.price : base.price
  const rate =
    base.rate > 0 ? base.rate : richer.rate > 0 ? richer.rate : base.rate
  const candidateMrp = base.mrp ?? richer.mrp
  // Keep strike/% OFF only when standard is still above the merged selling price
  const showDiscount =
    price > 0 && candidateMrp != null && candidateMrp > price
  const mrp = showDiscount ? candidateMrp : undefined
  const discountPercent = showDiscount
    ? base.discountPercent ??
      richer.discountPercent ??
      Math.max(1, Math.round((1 - price / candidateMrp!) * 100))
    : base.discountPercent ?? richer.discountPercent
  return {
    ...next,
    price,
    rate,
    mrp,
    discountPercent,
    hasDiscount: Boolean(
      showDiscount ||
        discountPercent != null ||
        base.hasDiscount ||
        richer.hasDiscount
    ),
    imageUrl: base.imageUrl || richer.imageUrl,
    unit: base.price > 0 || base.rate > 0 ? base.unit : richer.unit || base.unit,
  }
}

/** When deduping tagged + catalogue rows (same id), keep badges and a real selling price. */
export const mergeCatalogProductRows = (
  a: CatalogProduct,
  b: CatalogProduct
): CatalogProduct => {
  // Prefer a positive selling price; if both set, keep the lower (customer rate
  // beats an inflated MRP/list fallthrough from the other feed).
  const aOk = a.price > 0
  const bOk = b.price > 0
  let pricedFirst: CatalogProduct
  let other: CatalogProduct
  if (aOk && bOk) {
    pricedFirst = a.price <= b.price ? a : b
    other = pricedFirst === a ? b : a
  } else if (bOk) {
    pricedFirst = b
    other = a
  } else {
    pricedFirst = a
    other = b
  }
  return mergeCatalogBadgeFields(pricedFirst, other, { includeCommerce: true })
}

/** Upsert a product into a badge map keyed by normalized id (merge badge fields). */
export const upsertBadgeMap = (
  map: Map<string, CatalogProduct>,
  row: CatalogProduct
): void => {
  const key = catalogIdKey(row.id)
  if (!key) return
  const prev = map.get(key)
  map.set(
    key,
    prev ? mergeCatalogBadgeFields(prev, row, { includeCommerce: true }) : row
  )
}

/** Upsert into a name-keyed badge map (fallback when item codes diverge). */
export const upsertBadgeNameMap = (
  map: Map<string, CatalogProduct>,
  row: CatalogProduct
): void => {
  const key = catalogNameKey(row.name)
  if (!key) return
  const prev = map.get(key)
  if (!prev) {
    map.set(key, row)
    return
  }
  // Keep the row that carries more badge signal, then merge both
  const merged =
    badgeScore(row) >= badgeScore(prev)
      ? mergeCatalogBadgeFields(row, prev)
      : mergeCatalogBadgeFields(prev, row)
  map.set(key, merged)
}

/** Exact product-name key only — no substring fuzzy match (that flagged wrong SKUs). */
const findBadgeByName = (
  map: Map<string, CatalogProduct> | undefined,
  name: string
): CatalogProduct | undefined => {
  if (!map || map.size === 0) return undefined
  const key = catalogNameKey(name)
  if (!key) return undefined
  return map.get(key)
}

/**
 * Always-on badge pass over listing rows.
 * Top seller + sold qty only when item_code exactly matches the top-selling feed.
 * Non-matching top-selling SKUs never appear; unmatched listing rows get no badge/sold.
 */
export const applyCatalogBadges = (
  items: CatalogProduct[],
  opts: {
    badgeById?: Map<string, CatalogProduct>
    badgeByName?: Map<string, CatalogProduct>
    topSellerIds?: Set<string>
    /** Top-selling sold qty by exact item_code → “X sold in 6 months”. */
    soldById?: Map<string, number>
    /** When true, top feed finished loading (even if empty). */
    topFeedReady?: boolean
  }
): CatalogProduct[] => {
  const { badgeById, badgeByName, topSellerIds, soldById, topFeedReady } = opts
  const hasMaps =
    (badgeById && badgeById.size > 0) || (badgeByName && badgeByName.size > 0)
  const hasTopMaps =
    (topSellerIds && topSellerIds.size > 0) || (soldById && soldById.size > 0)
  if (!hasMaps && !hasTopMaps && !topFeedReady) {
    return items
  }

  return items.map((item) => {
    const idKey = catalogIdKey(item.id)
    const byId = idKey && badgeById ? badgeById.get(idKey) : undefined
    const byName = findBadgeByName(badgeByName, item.name)

    let next = item
    // Tags/schemes/price from exact id; name match never transfers top/sold
    if (byId) {
      const keepTop = next.isTopSeller
      const keepSold = next.soldLastMonth
      const keepSoldCap = next.soldCaption
      const keepSoldMonth = next.soldIsLastMonth
      next = mergeCatalogBadgeFields(next, byId, { includeCommerce: true })
      // Top/sold come only from topSellerIds / soldById below — not from badge merge
      next = {
        ...next,
        isTopSeller: keepTop,
        soldLastMonth: keepSold,
        soldCaption: keepSoldCap,
        soldIsLastMonth: keepSoldMonth,
      }
    }
    if (byName) {
      const keepTop = next.isTopSeller
      const keepSold = next.soldLastMonth
      const keepSoldCap = next.soldCaption
      const keepSoldMonth = next.soldIsLastMonth
      next = mergeCatalogBadgeFields(next, byName)
      next = {
        ...next,
        isTopSeller: keepTop,
        soldLastMonth: keepSold,
        soldCaption: keepSoldCap,
        soldIsLastMonth: keepSoldMonth,
      }
    }

    // Top feed only when caller still passes maps. Listing-only pages keep
    // whatever the catalogue payload already mapped (isTopSeller / soldLastMonth).
    if (hasTopMaps) {
      const isTop = Boolean(idKey && topSellerIds?.has(idKey))
      const soldFromMap =
        idKey && soldById ? soldById.get(idKey) : undefined
      const soldOk = soldFromMap != null && soldFromMap > 0
      next = {
        ...next,
        isTopSeller: isTop,
        soldLastMonth: soldOk ? soldFromMap : null,
        soldIsLastMonth: soldOk ? false : undefined,
        soldCaption: soldOk ? "sold in 6 months" : undefined,
      }
    }

    return next
  })
}

/**
 * Ensure selected filter tags are present on the product so scheme / image
 * ribbons can be derived even when the list payload omitted `tags`.
 */
export const mergeSelectedTagsIntoProduct = (
  product: CatalogProduct,
  selectedTags: string[]
): CatalogProduct => {
  if (!selectedTags.length) return product

  const existing = product.tagList?.length
    ? product.tagList
    : parseTags(product.tags)
  const byKey = new Map(existing.map((t) => [normalizeLoose(t), t]))
  let changed = false
  for (const sel of selectedTags) {
    const key = normalizeLoose(sel)
    if (!key || byKey.has(key)) continue
    byKey.set(key, sel.trim())
    changed = true
  }
  if (!changed && product.schemes.length > 0) return product

  const tagList = [...byKey.values()]
  const tagsField = tagList.join(",")
  const schemes = dedupeSchemes([
    ...product.schemes,
    ...parseSchemesFromTags(tagsField),
  ])
  const imageTags = nonSchemeImageTags(tagList, schemes)
  const isTopSeller = product.isTopSeller

  let offeredItemName = product.offeredItemName
  if (!offeredItemName) {
    const offerTag = tagList.find((t) => OFFER_TAG_RE.test(t))
    if (offerTag) offeredItemName = offerTag
  }

  return {
    ...product,
    tags: tagsField || product.tags,
    tagList,
    schemes,
    hasScheme: schemes.length > 0 || product.hasScheme,
    imageTags,
    isTopSeller,
    offeredItemName,
  }
}

export const PLACEHOLDER_IMAGE = "/no-image.svg"
