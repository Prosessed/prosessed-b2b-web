import { describe, expect, it } from "vitest"
import {
  adaptCatalogProduct,
  applyClientCatalogFilters,
  productHasOfferedItem,
} from "@/features/products/all-products-adapter"
import type { CatalogProduct } from "@/features/products/all-products-types"

const emptyFilters = {
  disc: 0,
  newer: 0,
  tags: [] as string[],
  top: false,
  sch: false,
  off: false,
}

const product = (
  partial: Partial<CatalogProduct> & Pick<CatalogProduct, "id" | "name">
): CatalogProduct => ({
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

describe("applyClientCatalogFilters — listing payload fields", () => {
  it("matches discount from a 20% Off tag when the listing has no computed percent", () => {
    const row = adaptCatalogProduct({
      item_code: "P-1",
      item_name: "Masala",
      price_list_rate: 100,
      tags: "20% Off,Hot Deals",
    })
    expect(row.discountPercent).toBe(20)
    expect(
      applyClientCatalogFilters([row], { ...emptyFilters, disc: 20 })
    ).toHaveLength(1)
    expect(
      applyClientCatalogFilters([row], { ...emptyFilters, disc: 30 })
    ).toHaveLength(0)
  })

  it("keeps has_discount rows when the listing has no percent", () => {
    const row = adaptCatalogProduct({
      item_code: "P-2",
      item_name: "Ghee",
      price_list_rate: 80,
      has_discount: 1,
    })
    expect(row.hasDiscount).toBe(true)
    expect(
      applyClientCatalogFilters([row], { ...emptyFilters, disc: 10 })
    ).toHaveLength(1)
  })

  it("treats scheme items as offered-item matches for the listing strip", () => {
    const row = adaptCatalogProduct({
      item_code: "P-3",
      item_name: "Butter",
      price_list_rate: 50,
      tags: "10+1",
      promotional_scheme_ids: ["PS-1"],
    })
    expect(productHasOfferedItem(row)).toBe(true)
    expect(
      applyClientCatalogFilters([row], { ...emptyFilters, off: true })
    ).toHaveLength(1)
  })

  it("does not hide every row when newer is on and listing has no creation date", () => {
    const rows = [
      product({ id: "A", name: "A" }),
      product({ id: "B", name: "B" }),
    ]
    expect(
      applyClientCatalogFilters(rows, { ...emptyFilters, newer: 30 })
    ).toHaveLength(2)
  })
})
