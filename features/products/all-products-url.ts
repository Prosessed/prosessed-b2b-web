import type { CatalogFilters, CatalogSort } from "./all-products-types"

const SORTS: CatalogSort[] = ["rec", "pa", "pd", "na"]

/**
 * Join with | (tags may contain commas / spaces / "+").
 * Do not pre-encode — URLSearchParams.set already percent-encodes (incl. "+").
 */
export const encodeTagsParam = (tags: string[]): string =>
  tags.map((t) => t.trim()).filter(Boolean).join("|")

export const decodeTagsParam = (raw: string | null): string[] => {
  if (!raw) return []
  // URLSearchParams.get already decoded once
  return raw
    .split("|")
    .map((part) => part.trim())
    .filter(Boolean)
}

/** Normalize tag labels for compare (case, spaces around punctuation). */
export const normalizeTag = (value: string): string =>
  value
    .trim()
    .toLowerCase()
    .replace(/\s*\/\s*/g, "/")
    .replace(/\s+/g, " ")

export const tagsEqual = (a: string, b: string): boolean =>
  normalizeTag(a) === normalizeTag(b)

export const DEFAULT_CATALOG_FILTERS: CatalogFilters = {
  brands: [],
  disc: 0,
  newer: 0,
  tags: [],
  top: false,
  sch: false,
  off: false,
  sort: "rec",
  q: "",
  cols: 4,
}

export const parseCatalogFiltersFromSearchParams = (
  sp: URLSearchParams
): CatalogFilters => {
  const brandsRaw = sp.get("brands") || sp.get("brand") || ""
  const brands = brandsRaw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)

  const sortRaw = sp.get("sort") || "rec"
  const legacySort: Record<string, CatalogSort> = {
    recommended: "rec",
    "name-asc": "na",
    "price-low": "pa",
    "price-high": "pd",
    featured: "rec",
  }
  const sort = (
    SORTS.includes(sortRaw as CatalogSort)
      ? sortRaw
      : legacySort[sortRaw] || "rec"
  ) as CatalogSort

  const colsN = Number(sp.get("cols"))
  const cols: 2 | 3 | 4 = colsN === 2 || colsN === 3 || colsN === 4 ? colsN : 4

  const discN = Number(sp.get("disc"))
  const disc = [10, 20, 30, 40].includes(discN) ? discN : 0

  // The listing has no creation dates, so old ?newer= links are ignored.
  const newer = 0

  // Prefer pipe-separated tags; fall back to legacy comma lists
  const tagsRaw = sp.get("tags") || ""
  const tags = tagsRaw.includes("|")
    ? decodeTagsParam(tagsRaw)
    : tagsRaw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)

  return {
    category: sp.get("category") || undefined,
    brands,
    disc,
    newer,
    tags,
    top: sp.get("top") === "1" || sp.get("top") === "true",
    sch: sp.get("sch") === "1" || sp.get("sch") === "true",
    off: sp.get("off") === "1" || sp.get("off") === "true",
    previouslyBought:
      sp.get("previously_bought") === "true" || sp.get("previously_bought") === "1",
    sort,
    q: (sp.get("search") || sp.get("q") || "").trim(),
    cols,
  }
}

export const catalogFiltersToQuery = (
  f: CatalogFilters,
  base?: URLSearchParams
): URLSearchParams => {
  const next = new URLSearchParams(base ? base.toString() : "")
  const drop = [
    "brands",
    "brand",
    "sort",
    "cols",
    "disc",
    "newer",
    "tags",
    "top",
    "sch",
    "off",
    "search",
    "q",
    "category",
    "page_size",
    "view",
    "tag",
    "tagged",
    "previously_bought",
  ]
  for (const k of drop) next.delete(k)

  if (f.category) next.set("category", f.category)
  if (f.brands.length) next.set("brands", f.brands.join(","))
  if (f.sort !== "rec") next.set("sort", f.sort)
  if (f.cols !== 4) next.set("cols", String(f.cols))
  if (f.disc) next.set("disc", String(f.disc))
  if (f.newer) next.set("newer", String(f.newer))
  if (f.tags.length) next.set("tags", encodeTagsParam(f.tags))
  if (f.top) next.set("top", "1")
  if (f.sch) next.set("sch", "1")
  if (f.off) next.set("off", "1")
  if (f.q) next.set("search", f.q)
  if (f.previouslyBought) next.set("previously_bought", "true")
  return next
}

export const countActiveSidebarFilters = (f: CatalogFilters): number =>
  (f.disc ? 1 : 0) +
  (f.newer ? 1 : 0) +
  f.tags.length +
  f.brands.length +
  (f.top ? 1 : 0) +
  (f.sch ? 1 : 0) +
  (f.off ? 1 : 0)

export const SCROLL_STORAGE_KEY = "ap-products-scroll"
