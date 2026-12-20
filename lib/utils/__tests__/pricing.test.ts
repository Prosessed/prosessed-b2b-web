import { describe, expect, it } from "vitest"
import {
  getTierRate,
  resolveQuantityPrice,
  sortTiersAscending,
  type QuantityPricing,
} from "@/lib/utils/pricing"

const qp: QuantityPricing = {
  enabled: true,
  pricing_mode: "all_units",
  uoms: [
    {
      uom: "Carton",
      base_rate: 100,
      tiers: [
        { min_qty: 10, rate: 90 },
        { min_qty: 5, rate: 95 },
        { min_qty: 20, rate: 80 },
      ],
    },
  ],
}

describe("quantity tier selection", () => {
  it("sorts tiers ascending by min_qty", () => {
    const sorted = sortTiersAscending(qp.uoms![0].tiers)
    expect(sorted.map((t) => t.min_qty)).toEqual([5, 10, 20])
  })

  it("picks highest eligible tier for qty", () => {
    const tiers = sortTiersAscending(qp.uoms![0].tiers)
    expect(getTierRate(tiers, 1, 100)).toBe(100)
    expect(getTierRate(tiers, 5, 100)).toBe(95)
    expect(getTierRate(tiers, 10, 100)).toBe(90)
    expect(getTierRate(tiers, 25, 100)).toBe(80)
  })

  it("resolveQuantityPrice applies strikethrough when below base", () => {
    const resolved = resolveQuantityPrice({
      quantityPricing: qp,
      selectedUom: "Carton",
      qty: 12,
    })
    expect(resolved?.sellPrice).toBe(90)
    expect(resolved?.baseRate).toBe(100)
    expect(resolved?.showStrikethrough).toBe(true)
  })
})
