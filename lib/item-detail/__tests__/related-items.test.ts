import { describe, expect, it } from "vitest"
import {
  applyBoughtBeforeToCards,
  buildBoughtBeforeByCode,
  buildRelCards,
  buildSimilarSearchTerms,
  getBoughtBeforeLabel,
  mergeRelatedApiItems,
} from "@/lib/item-detail/related-items"

describe("related-items", () => {
  it("formats bought-before chip with qty and uom", () => {
    expect(
      getBoughtBeforeLabel({
        item_code: "A",
        last_qty: 3,
        default_sales_uom: "Carton",
      })
    ).toBe("3 Carton")
  })

  it("keeps zero-price items and excludes the current SKU", () => {
    const cards = buildRelCards(
      [
        { item_code: "A", price_list_rate: 0 },
        { item_code: "B", price_list_rate: 12 },
        { item_code: "CUR", price_list_rate: 9 },
      ],
      new Set(["cur"])
    )
    expect(cards.map((c) => c.id)).toEqual(["A", "B"])
    expect(cards[0].priceUnavailable).toBe(true)
  })

  it("applies bought-before chips from most-bought rows", () => {
    const map = buildBoughtBeforeByCode([
      { item_code: "BTR-1", qty: 3, uom: "Unit" },
    ])
    const cards = applyBoughtBeforeToCards(
      [
        {
          id: "BTR-1",
          name: "Butter",
          price: 12,
          image: "",
        },
      ],
      map
    )
    expect(cards[0].boughtBeforeLabel).toBe("3 Unit")
  })

  it("builds similar terms from the item name, not All Item Groups", () => {
    const terms = buildSimilarSearchTerms("Kurkure Solid Masti", {
      category: "All Item Groups",
      itemCode: "P-05494",
    })
    expect(terms[0]).toBe("kurkure")
    expect(terms).not.toContain("all item")
    expect(terms.some((t) => t.toLowerCase().includes("kurkure"))).toBe(true)
  })

  it("skips pack sizes and keeps product words for names like CHANA DAHL 12X1KG", () => {
    const terms = buildSimilarSearchTerms("CHANA DAHL 12X1KG", {
      category: "Beans, Pasta & Noodles",
      itemCode: "1104",
    })
    expect(terms[0]).toBe("chana")
    expect(terms).toContain("chana dahl")
    expect(terms).toContain("dahl")
    expect(terms).toContain("beans")
    expect(terms.every((t) => !/12x1kg/i.test(t))).toBe(true)
    // Numeric SKU alone is not a useful similar key
    expect(terms).not.toContain("1104")
  })

  it("merges Item list + search rows and prefers priced commerce data", () => {
    const merged = mergeRelatedApiItems(
      [
        { name: "P-06105", item_name: "Amul Ghee", image: null },
        { name: "P-05652", item_name: "Amul Cow Ghee 1ltr" },
        { name: "10012", item_name: "Amul Milk 500ml" },
      ],
      [
        {
          item_code: "P-06105",
          item_name: "Amul Ghee",
          price_list_rate: 12,
          image: "/files/ghee.png",
        },
      ]
    )
    expect(merged).toHaveLength(3)
    const priced = merged.find((r) => r.item_code === "P-06105")
    expect(priced?.price_list_rate).toBe(12)
    expect(priced?.image).toBe("/files/ghee.png")
    expect(merged.some((r) => r.item_code === "P-05652")).toBe(true)
  })
})