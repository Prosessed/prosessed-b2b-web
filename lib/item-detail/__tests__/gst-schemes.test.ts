import { describe, expect, it } from "vitest"
import { applyGstToAmount, gstAmountOf, resolveGstRate } from "@/lib/item-detail/gst"
import {
  evaluateDealProgress,
  normalizePricingRules,
  resolvePricingRuleDetails,
} from "@/lib/item-detail/schemes"
import { resolveLastOrder } from "@/lib/item-detail/last-order"

describe("GST ex/inc totals", () => {
  it("resolves rate from aliases and normalizes percent form", () => {
    expect(resolveGstRate({ gst_rate: 0.1 })).toBe(0.1)
    expect(resolveGstRate({ tax_rate: 10 })).toBe(0.1)
    expect(resolveGstRate({})).toBe(0)
  })

  it("applies GST only in inc mode", () => {
    expect(applyGstToAmount(100, 0.1, "ex")).toBe(100)
    expect(applyGstToAmount(100, 0.1, "inc")).toBeCloseTo(110)
    expect(gstAmountOf(100, 0.1)).toBeCloseTo(10)
  })
})

describe("scheme and offer progress", () => {
  it("marks scheme applied when qty reaches buy threshold for matching UOM", () => {
    const deals = normalizePricingRules([
      {
        name: "s1",
        custom_offer_text: "Buy 5 Carton, get 1 free",
        custom_pricing_rule_description: "Scheme",
      },
    ])
    const progress = evaluateDealProgress({
      deals,
      selectedUom: "Carton",
      qty: 5,
      orderValueEx: 0,
    })
    expect(progress[0].applied).toBe(true)
    expect(progress[0].statusText).toContain("Applied")
  })

  it("reads ERP product-discount rows without custom_offer_text", () => {
    const deals = normalizePricingRules([
      {
        name: "PR-1",
        title: "UI Demo - Buy 5 Get 1",
        min_qty: 5,
        uom: "Carton",
        same_item: 1,
        free_qty: 1,
        price_or_product_discount: "Product Discount",
      },
    ])
    expect(deals[0].kind).toBe("scheme")
    expect(deals[0].buy).toBe(5)
    expect(deals[0].unit).toBe("Carton")
  })

  it("does not surface bare Pricing Rule document codes as extra offers", () => {
    const deals = normalizePricingRules([
      {
        name: "PR-00057",
        title: "PR-00057",
      },
      {
        name: "PR-2",
        title: "Buy 1 Carton, get 1 free",
        custom_offer_text: "Buy 1 Carton, get 1 free",
        min_qty: 1,
        uom: "Kg",
        same_item: 1,
        free_qty: 1,
        price_or_product_discount: "Product Discount",
      },
    ])
    expect(deals).toHaveLength(1)
    expect(deals[0].kind).toBe("scheme")
    expect(deals[0].buy).toBe(1)
  })

  it("treats price discount with min_qty as offer, not BOGO scheme", () => {
    const deals = normalizePricingRules([
      {
        name: "PRLE-0072",
        title: "UI Demo - 5 AUD Off Amul Ghee",
        min_qty: 2,
        uom: "Kg",
        discount_amount: 5,
        price_or_product_discount: "Price",
      },
    ])
    expect(deals[0].kind).toBe("offer")
    expect(deals[0].buy).toBe(2)
    expect(deals[0].unit).toBe("Kg")
  })

  it("applies qty offer when Pricing Rule UOM is blank", () => {
    const deals = normalizePricingRules([
      {
        name: "PRLE-0072",
        title: "UI Demo - 5 AUD Off",
        min_qty: 2,
        discount_amount: 5,
        price_or_product_discount: "Price",
      },
    ])
    const progress = evaluateDealProgress({
      deals,
      selectedUom: "Kg",
      qty: 5,
      orderValueEx: 47.5,
    })
    expect(progress[0].applied).toBe(true)
    expect(progress[0].statusText).toContain("Applied")
  })

  it("resolves pricing_rules alias from item payload", () => {
    expect(
      resolvePricingRuleDetails({
        item_code: "X",
        pricing_rules: [{ name: "a", title: "Offer", min_amt: 100 }],
      }).length
    ).toBe(1)
  })

  it("shows Add N more when below scheme threshold", () => {
    const deals = normalizePricingRules([
      {
        name: "s1",
        custom_offer_text: "Buy 5 Carton, get 1 free",
      },
    ])
    const progress = evaluateDealProgress({
      deals,
      selectedUom: "Carton",
      qty: 3,
      orderValueEx: 0,
    })
    expect(progress[0].applied).toBe(false)
    expect(progress[0].statusText).toMatch(/Add 2 more/)
  })
})

describe("last order / reorder payload", () => {
  it("reads nested last_order aliases", () => {
    const info = resolveLastOrder({
      last_order: { qty: 5, uom: "Carton", date: "Tue 2 Dec", every: "every ~2 weeks" },
    })
    expect(info).toEqual({
      qty: 5,
      uom: "Carton",
      dateLabel: "Tue 2 Dec",
      cadenceLabel: "every ~2 weeks",
    })
  })

  it("returns null when qty/uom missing", () => {
    expect(resolveLastOrder({ last_ordered_date: "yesterday" })).toBeNull()
  })
})
