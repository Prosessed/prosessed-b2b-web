import type { ItemRelCardProps } from "@/components/item-detail/item-rel-card"
import { normalizeItemCode } from "@/lib/cart/utils"
import { getFirstImageUrl } from "@/lib/utils/image-url"

/**
 * Loose shape of an item row returned by items / search / most-bought endpoints.
 * Fields mirror what ProductRow already reads; nothing here is newly invented
 * except the optional purchase-history fields below.
 */
export type RelatedApiItem = {
  item_code?: string
  item_name?: string
  name?: string
  image?: string | string[] | null
  price_list_rate?: number
  rate?: number
  price?: number
  default_sales_uom?: string
  stock_uom?: string
  uom?: string
  uoms?: Array<{ uom?: string }>
  tags?: string
  // TODO(api): purchase-history fields on get_most_bought_items_vtwo are not documented.
  // Read defensively; absent fields simply fall back to the plain "Bought before" chip.
  purchase_count?: number
  last_qty?: number
  qty?: number
  ordered_qty?: number
  total_qty?: number
  last_ordered_qty?: number
}

/** Envelope shapes seen across endpoints (wrapped in `message` or direct). */
type ItemsEnvelope = {
  items?: unknown
  data?: unknown
  item_list?: unknown
  message?: { items?: unknown; data?: unknown; item_list?: unknown } | null
} | null | undefined

const asItemArray = (value: unknown): RelatedApiItem[] | null =>
  Array.isArray(value) ? (value as RelatedApiItem[]) : null

export const extractItems = (payload: ItemsEnvelope | unknown): RelatedApiItem[] => {
  if (Array.isArray(payload)) return payload as RelatedApiItem[]
  const envelope = payload as ItemsEnvelope
  return (
    asItemArray(envelope?.message?.items) ??
    asItemArray(envelope?.message?.data) ??
    asItemArray(envelope?.message?.item_list) ??
    asItemArray(envelope?.items) ??
    asItemArray(envelope?.data) ??
    asItemArray(envelope?.item_list) ??
    []
  )
}

const positiveNumber = (value: unknown): number | null => {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? n : null
}

const resolveItemUom = (item: RelatedApiItem): string | null =>
  item.default_sales_uom?.trim() ||
  item.stock_uom?.trim() ||
  item.uom?.trim() ||
  item.uoms?.[0]?.uom?.trim() ||
  null

/** "Bought before · {label}" label; empty string when no history detail is available. */
export const getBoughtBeforeLabel = (item: RelatedApiItem): string => {
  const uom = resolveItemUom(item) || "Unit"
  const lastQty =
    positiveNumber(item.last_qty) ??
    positiveNumber(item.last_ordered_qty) ??
    positiveNumber(item.ordered_qty) ??
    positiveNumber(item.qty) ??
    positiveNumber(item.total_qty) ??
    positiveNumber(item.purchase_count)
  if (lastQty) return `${lastQty} ${uom}`
  return ""
}

export const buildBoughtBeforeByCode = (
  boughtItems: RelatedApiItem[]
): Map<string, string> => {
  const map = new Map<string, string>()
  for (const item of boughtItems) {
    const code = normalizeItemCode(item.item_code || "")
    if (!code || map.has(code)) continue
    map.set(code, getBoughtBeforeLabel(item))
  }
  return map
}

export const applyBoughtBeforeToCards = (
  cards: ItemRelCardProps[],
  boughtByCode: Map<string, string>
): ItemRelCardProps[] => {
  if (boughtByCode.size === 0) return cards
  return cards.map((card) => {
    const code = normalizeItemCode(card.id)
    if (!boughtByCode.has(code)) return card
    return { ...card, boughtBeforeLabel: boughtByCode.get(code) ?? "" }
  })
}

const resolveStatusBadge = (item: RelatedApiItem): string | undefined => {
  const raw = (item as { status?: string }).status?.trim()
  if (raw && /^pending$/i.test(raw)) return "PENDING"
  return undefined
}

export const toItemRelCardProps = (
  item: RelatedApiItem,
  options?: { withBoughtBefore?: boolean }
): ItemRelCardProps | null => {
  const id =
    item.item_code?.trim() ||
    (typeof item.name === "string" && item.name.trim() && item.name !== item.item_name
      ? item.name.trim()
      : "") ||
    ""
  if (!id) return null

  const uom0 =
    Array.isArray(item.uoms) && item.uoms.length > 0
      ? (item.uoms[0] as { price_list_rate?: number; rate?: number })
      : null
  const price = Number(
    item.price_list_rate ??
      item.rate ??
      item.price ??
      uom0?.price_list_rate ??
      uom0?.rate ??
      0
  )
  const rate = Number(
    item.rate ?? item.price_list_rate ?? item.price ?? uom0?.rate ?? uom0?.price_list_rate ?? 0
  )
  const effective = rate > 0 ? rate : price

  return {
    id,
    name: item.item_name ?? item.name ?? id,
    price,
    rate,
    image: getFirstImageUrl(item.image) ?? "",
    unit: resolveItemUom(item) ?? undefined,
    badge: resolveStatusBadge(item),
    boughtBeforeLabel: options?.withBoughtBefore ? getBoughtBeforeLabel(item) : undefined,
    priceUnavailable: !Number.isFinite(effective) || effective <= 0,
  }
}

/** Maps API rows to card props, dropping excluded codes and duplicates. */
export const buildRelCards = (
  items: RelatedApiItem[],
  excludedCodes: ReadonlySet<string>,
  options?: { withBoughtBefore?: boolean }
): ItemRelCardProps[] => {
  const seen = new Set(excludedCodes)
  const cards: ItemRelCardProps[] = []
  for (const item of items) {
    const card = toItemRelCardProps(item, options)
    if (!card) continue
    const key = normalizeItemCode(card.id)
    if (seen.has(key)) continue
    seen.add(key)
    cards.push(card)
  }
  return cards
}

/** Map key (lowercased). Item.get_list uses `name` as the item code. */
const relatedItemCodeKey = (item: RelatedApiItem): string => {
  if (item.item_code?.trim()) return normalizeItemCode(item.item_code)
  if (typeof item.name === "string" && item.name.trim()) {
    return normalizeItemCode(item.name)
  }
  return ""
}

const relatedItemCodeDisplay = (item: RelatedApiItem): string =>
  item.item_code?.trim() ||
  (typeof item.name === "string" && item.name.trim() && item.name !== item.item_name
    ? item.name.trim()
    : "") ||
  (typeof item.name === "string" ? item.name.trim() : "") ||
  ""

const relatedItemHasPrice = (item: RelatedApiItem): boolean => {
  const n = Number(item.price_list_rate ?? item.rate ?? item.price ?? 0)
  return Number.isFinite(n) && n > 0
}

const relatedItemHasImage = (item: RelatedApiItem): boolean =>
  Boolean(
    getFirstImageUrl(item.image) ||
      getFirstImageUrl((item as { website_image?: string | string[] | null }).website_image)
  )

/** Prefer commerce rows (price/image) when merging Item list + search hits. */
export const preferRicherRelatedItem = (
  a: RelatedApiItem,
  b: RelatedApiItem
): RelatedApiItem => {
  const priced = relatedItemHasPrice(b) ? b : relatedItemHasPrice(a) ? a : null
  const imaged = relatedItemHasImage(b) ? b : relatedItemHasImage(a) ? a : null
  return {
    ...a,
    ...b,
    item_code:
      relatedItemCodeDisplay(b) || relatedItemCodeDisplay(a) || a.item_code || b.item_code,
    item_name: a.item_name || b.item_name || a.name || b.name,
    image:
      imaged?.image ||
      a.image ||
      b.image ||
      (a as { website_image?: string | string[] | null }).website_image ||
      (b as { website_image?: string | string[] | null }).website_image ||
      null,
    price_list_rate:
      priced?.price_list_rate ?? priced?.rate ?? priced?.price ?? a.price_list_rate ?? b.price_list_rate,
    rate: priced?.rate ?? priced?.price_list_rate ?? priced?.price ?? a.rate ?? b.rate,
  }
}

/** Dedupe related API rows by item code across multiple sources. */
export const mergeRelatedApiItems = (
  ...lists: RelatedApiItem[][]
): RelatedApiItem[] => {
  const byCode = new Map<string, RelatedApiItem>()
  for (const list of lists) {
    for (const row of list) {
      const key = relatedItemCodeKey(row)
      if (!key) continue
      const displayCode = relatedItemCodeDisplay(row) || key
      const normalized: RelatedApiItem = {
        ...row,
        item_code: displayCode,
        item_name:
          row.item_name ||
          (row.name && row.name !== displayCode ? row.name : undefined),
        image:
          row.image ||
          (row as { website_image?: string | string[] | null }).website_image ||
          null,
      }
      const prev = byCode.get(key)
      byCode.set(key, prev ? preferRicherRelatedItem(prev, normalized) : normalized)
    }
  }
  return [...byCode.values()]
}

const STOP_WORDS = new Set([
  "and",
  "the",
  "for",
  "with",
  "from",
  "pack",
  "pcs",
  "all",
  "item",
  "items",
  "group",
  "groups",
  "product",
  "products",
  "carton",
  "ctn",
  "unit",
  "units",
])

/** Pack sizes / noise like "12x1kg", "25kg", "500ml" — bad similar-search keys. */
const isPackOrNoiseWord = (word: string): boolean => {
  if (!word) return true
  if (STOP_WORDS.has(word)) return true
  if (/^\d/.test(word)) return true
  if (/^\d+x\d+/i.test(word)) return true
  if (/^(kg|g|mg|ml|ltr|liter|litre|oz|lb|lbs)$/i.test(word)) return true
  return false
}

const significantWords = (value: string): string[] =>
  value
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length >= 3 && !isPackOrNoiseWord(word))

/**
 * TODO(api): no "similar items" endpoint exists.
 * Prefer product words (e.g. "chana", "chana dahl", "dahl") — never pack sizes
 * or root categories like "All Item Groups".
 */
export const buildSimilarSearchTerms = (
  itemName: string,
  options?: { category?: string | null; itemCode?: string | null }
): string[] => {
  const terms: string[] = []
  const push = (term: string) => {
    const next = term.replace(/\s+/g, " ").trim()
    if (next.length < 2) return
    if (!terms.includes(next)) terms.push(next)
  }

  const nameWords = significantWords(itemName)
  if (nameWords[0]) push(nameWords[0])
  if (nameWords.length >= 2) {
    push(`${nameWords[0]} ${nameWords[1]}`)
    // Second word alone helps when the first is too rare/unique (e.g. "dahl")
    if (nameWords[1].length >= 3) push(nameWords[1])
  }

  const code = (options?.itemCode || "").trim()
  if (code) {
    const codeHead = code.split(/[-_/]/)[0]?.trim()
    // Skip numeric-only SKU heads ("1104") — they don't find similar names
    if (codeHead && codeHead.length >= 2 && !/^\d+$/.test(codeHead)) {
      push(codeHead)
    }
  }

  const categoryWords = significantWords(options?.category || "")
  // Skip ultra-generic roots
  if (
    categoryWords[0] &&
    categoryWords[0] !== "all" &&
    !["item", "items", "group", "groups"].includes(categoryWords[0])
  ) {
    push(categoryWords[0])
  }

  if (terms.length === 0) {
    const compact = itemName.replace(/\s+/g, " ").trim()
    if (compact.length >= 2) push(compact)
  }

  return terms
}

/** Primary term for the first search request. */
export const buildSimilarSearchTerm = (
  itemName: string,
  fallback = ""
): string => buildSimilarSearchTerms(itemName, { category: fallback })[0] || ""
