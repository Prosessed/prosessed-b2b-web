/** Catalog product shape for the All Products page (typed adapter). */
export type CatalogScheme = {
  buy: number
  free: number
}

export type CatalogProduct = {
  id: string
  name: string
  price: number
  /** Original / list price when discounted */
  mrp?: number
  discountPercent?: number
  /** Listing `has_discount` when the payload has no computed percent */
  hasDiscount?: boolean
  unit: string
  category: string
  brand: string
  imageUrl?: string
  schemes: CatalogScheme[]
  /** True when item has a scheme (including API flag without N+M detail) */
  hasScheme: boolean
  offeredItemName?: string
  isTopSeller: boolean
  /** null when API does not provide a sold/bought qty */
  soldLastMonth: number | null
  /**
   * When true, card may say "sold last month".
   * When false, qty is from top-selling / purchase history — show "sold" only.
   */
  soldIsLastMonth?: boolean
  /** e.g. "sold in 6 months" for card v3 `qty_sold_6_months` */
  soldCaption?: string
  /** ISO date or days-since for New Arrivals; null when unknown */
  addedDate: string | null
  /** Raw rate used for cart mutations */
  rate: number
  /** Comma-separated tags string from API */
  tags?: string
  /** Parsed tag labels for filtering / Tag sidebar */
  tagList: string[]
  /** Non-scheme tags to show as image ribbons (e.g. Hot Deals) */
  imageTags: string[]
}

export type CatalogBrandCount = {
  name: string
  count: number
}

export type CatalogSort = "rec" | "pa" | "pd" | "na"

export type CatalogFilters = {
  category?: string
  brands: string[]
  /** Min discount % (10 | 20 | 30 | 40); 0 = off */
  disc: number
  /** New arrivals window in days (30 | 90); 0 = off */
  newer: number
  /** Selected item tags (exact labels from catalogue) */
  tags: string[]
  top: boolean
  sch: boolean
  off: boolean
  sort: CatalogSort
  q: string
  cols: 2 | 3 | 4
  /** Show only items the customer has bought before */
  previouslyBought?: boolean
}

export type CatalogPageResult = {
  items: CatalogProduct[]
  total: number
  hasNextPage: boolean
  brands: CatalogBrandCount[]
}
