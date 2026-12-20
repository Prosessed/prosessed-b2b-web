import { describe, expect, it } from "vitest"
import { applyCatalogBadges } from "@/features/products/all-products-adapter"
import type { CatalogProduct } from "@/features/products/all-products-types"

const base = (partial: Partial<CatalogProduct> & Pick<CatalogProduct, "id" | "name">): CatalogProduct => ({
  price: 10,
  unit: "Unit",
  category: "Food",
  brand: "AMUL",
  schemes: [],
  hasScheme: false,
  isTopSeller: false,
  soldLastMonth: null,
  addedDate: null,
  rate: 10,
  tagList: [],
  imageTags: [],
  ...partial,
})

describe("applyCatalogBadges — top selling exact item_code map", () => {
  it("badges + sold only on exact item_code match", () => {
    const listing = [
      base({ id: "P-06105", name: "Amul Ghee", isTopSeller: true, soldLastMonth: 99 }),
      base({ id: "P-99999", name: "Amul Ghee Extra", isTopSeller: true, soldLastMonth: 50 }),
    ]
    const topSellerIds = new Set(["p-06105"])
    const soldById = new Map([["p-06105", 150511]])

    const out = applyCatalogBadges(listing, {
      topSellerIds,
      soldById,
      topFeedReady: true,
    })

    expect(out[0].isTopSeller).toBe(true)
    expect(out[0].soldLastMonth).toBe(150511)
    expect(out[0].soldCaption).toBe("sold in 6 months")
    expect(out[0].soldIsLastMonth).toBe(false)

    expect(out[1].isTopSeller).toBe(false)
    expect(out[1].soldLastMonth).toBeNull()
    expect(out[1].soldCaption).toBeUndefined()
  })

  it("does not transfer top/sold via similar product names", () => {
    const listing = [
      base({ id: "A", name: "Amul Ghee" }),
      base({ id: "B", name: "Amul Ghee 1L" }),
    ]
    const out = applyCatalogBadges(listing, {
      topSellerIds: new Set(["a"]),
      soldById: new Map([["a", 10]]),
      topFeedReady: true,
      badgeByName: new Map([
        [
          "amul ghee",
          base({
            id: "A",
            name: "Amul Ghee",
            isTopSeller: true,
            soldLastMonth: 10,
            soldCaption: "sold in 6 months",
          }),
        ],
      ]),
    })

    expect(out[0].isTopSeller).toBe(true)
    expect(out[0].soldLastMonth).toBe(10)
    expect(out[1].isTopSeller).toBe(false)
    expect(out[1].soldLastMonth).toBeNull()
  })

  it("keeps listing top/sold when no top-selling feed is supplied", () => {
    const listing = [
      base({ id: "X", name: "Anything", isTopSeller: true, soldLastMonth: 7 }),
    ]
    const out = applyCatalogBadges(listing, {
      topSellerIds: new Set(),
      soldById: new Map(),
      topFeedReady: true,
    })
    expect(out[0].isTopSeller).toBe(true)
    expect(out[0].soldLastMonth).toBe(7)
  })
})
