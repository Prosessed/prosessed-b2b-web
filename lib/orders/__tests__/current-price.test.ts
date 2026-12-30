import { describe, expect, it, vi } from "vitest"
import { repriceLines } from "@/lib/orders/current-price"

const detail = {
  default_sales_uom: "Carton",
  uoms: [
    { uom: "Carton", price_list_rate: 66 },
    { uom: "Unit", price_list_rate: 5.5 },
  ],
}

describe("BUG-18 repriceLines", () => {
  it("uses today's price for the unit that was ordered", async () => {
    const lines = [{ code: "A", qty: 2, uom: "Unit", old: 4 }]
    const result = await repriceLines(lines, (l) => l, async () => detail)
    expect(result.priced).toEqual([{ line: lines[0], rate: 5.5, uom: "Unit" }])
    expect(result.skipped).toEqual([])
  })

  it("skips a line whose price cannot be found, without losing the others", async () => {
    const lines = [
      { code: "A", qty: 1, uom: "Carton" },
      { code: "B", qty: 1, uom: "Carton" },
    ]
    const lookup = vi.fn(async (code: string) => {
      if (code === "B") throw new Error("417")
      return detail
    })
    const result = await repriceLines(lines, (l) => l, lookup)
    expect(result.priced.map((p) => p.line.code)).toEqual(["A"])
    expect(result.skipped.map((l) => l.code)).toEqual(["B"])
  })
})
