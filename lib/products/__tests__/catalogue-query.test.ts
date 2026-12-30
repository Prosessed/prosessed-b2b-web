import { describe, expect, it } from "vitest"
import {
  applyFilterPatch,
  catalogueServerKey,
  catalogueSource,
  isCatalogueTruncated,
  needsFullCatalogue,
} from "@/lib/products/catalogue-query"
import { sortCatalogClient } from "@/features/products/all-products-adapter"
import {
  catalogFiltersToQuery,
  DEFAULT_CATALOG_FILTERS,
  parseCatalogFiltersFromSearchParams,
} from "@/features/products/all-products-url"
import type { CatalogProduct } from "@/features/products/all-products-types"

const filters = { ...DEFAULT_CATALOG_FILTERS }

describe("BUG-08 category or brand during a search", () => {
  it("does not change the server key for a 1-2 character term no search runs for", () => {
    expect(catalogueServerKey({ brands: [], q: "ab" })).toBe(catalogueServerKey({ brands: [], q: "" }))
    expect(catalogueServerKey({ brands: [], q: "abc" })).not.toBe(catalogueServerKey({ brands: [], q: "" }))
  })

  it("clears the search when a category or brand is chosen", () => {
    const searching = { ...filters, q: "ghee" }
    expect(applyFilterPatch(searching, { category: "Sweets" })).toMatchObject({ q: "", category: "Sweets" })
    expect(applyFilterPatch(searching, { brands: ["Amul"] })).toMatchObject({ q: "", brands: ["Amul"] })
    expect(applyFilterPatch(searching, { sort: "pa" }).q).toBe("ghee")
    expect(applyFilterPatch(searching, { brands: [] }).q).toBe("ghee")
  })
})

describe("BUG-07 sorting covers the whole catalogue", () => {
  it("needs every item for any sort but Recommended", () => {
    expect(needsFullCatalogue("rec")).toBe(false)
    expect(needsFullCatalogue("pa")).toBe(true)
    expect(needsFullCatalogue("pd")).toBe(true)
    expect(needsFullCatalogue("na")).toBe(true)
  })

  it("puts unpriced items last in both price orders", () => {
    const rows = [
      { id: "free", price: 0 },
      { id: "dear", price: 9 },
      { id: "cheap", price: 1 },
    ] as CatalogProduct[]
    expect(sortCatalogClient(rows, "pa").map((r) => r.id)).toEqual(["cheap", "dear", "free"])
    expect(sortCatalogClient(rows, "pd").map((r) => r.id)).toEqual(["dear", "cheap", "free"])
  })

  it("flags a catalogue larger than the scan cap", () => {
    expect(isCatalogueTruncated(656)).toBe(false)
    expect(isCatalogueTruncated(2001)).toBe(true)
  })
})

describe("BUG-11 previously bought view", () => {
  const parse = (query: string) => parseCatalogFiltersFromSearchParams(new URLSearchParams(query))

  it("reads and keeps previously_bought", () => {
    const parsed = parse("previously_bought=true")
    expect(parsed.previouslyBought).toBe(true)
    expect(catalogFiltersToQuery({ ...parsed, sort: "pa" }).get("previously_bought")).toBe("true")
  })

  it("uses the bought list unless searching or browsing a category", () => {
    const bought = { ...filters, previouslyBought: true }
    expect(catalogueSource(bought)).toBe("bought")
    expect(catalogueSource({ ...bought, q: "ghee" })).toBe("search")
    expect(catalogueSource({ ...bought, category: "Sweets" })).toBe("listing")
    expect(catalogueSource(filters)).toBe("listing")
  })

  it("leaves the view when a category is chosen", () => {
    const bought = { ...filters, previouslyBought: true }
    expect(applyFilterPatch(bought, { category: undefined }).previouslyBought).toBe(false)
    expect(applyFilterPatch(bought, { brands: ["Amul"] }).previouslyBought).toBe(true)
  })
})

describe("BUG-22 old ?newer= links", () => {
  it("ignores newer", () => {
    expect(parseCatalogFiltersFromSearchParams(new URLSearchParams("newer=30")).newer).toBe(0)
    expect(parseCatalogFiltersFromSearchParams(new URLSearchParams("newer=90")).newer).toBe(0)
  })
})
