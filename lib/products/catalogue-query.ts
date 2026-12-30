import type { CatalogFilters, CatalogSort } from "@/features/products/all-products-types"
import { SEARCH_MIN_CHARS } from "@/lib/search/constants"

/** Largest catalogue the browser will load to sort or filter it. */
export const CATALOGUE_SCAN_CAP = 2000

export type CatalogueSource = "search" | "bought" | "listing"

export const catalogueSource = (
  f: Pick<CatalogFilters, "q" | "category" | "previouslyBought">
): CatalogueSource => {
  if (f.q.length >= SEARCH_MIN_CHARS) return "search"
  if (f.previouslyBought && !f.category) return "bought"
  return "listing"
}

/** Identity of the server query. A term too short to search does not change it. */
export const catalogueServerKey = (args: {
  category?: string
  brands: string[]
  q: string
  bought?: boolean
}): string =>
  JSON.stringify({
    c: args.category || "",
    b: [...args.brands].sort(),
    q: args.q.length >= SEARCH_MIN_CHARS ? args.q : "",
    ...(args.bought ? { bought: true } : {}),
  })

/** Search ignores category and brand, so choosing one leaves the search. */
export const applyFilterPatch = (
  filters: CatalogFilters,
  patch: Partial<CatalogFilters>
): CatalogFilters => {
  const next = { ...filters, ...patch }
  const choseCategory = "category" in patch
  const choseBrand = Boolean(patch.brands?.length)
  if (choseCategory || choseBrand) next.q = ""
  // The bought list cannot be narrowed by category.
  if (choseCategory) next.previouslyBought = false
  return next
}

/** The server cannot sort by price or name, so those sorts need every item. */
export const needsFullCatalogue = (sort: CatalogSort): boolean => sort !== "rec"

export const isCatalogueTruncated = (total: number): boolean => total > CATALOGUE_SCAN_CAP
