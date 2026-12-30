import { describe, expect, it } from "vitest"
import { resolveGstRate } from "@/lib/item-detail/gst"
import { formatItemTaxRate } from "@/lib/item-detail/product-details"

describe("BUG-19 one tax rate for the toggle and the table", () => {
  it("reads item_tax_rate for the GST toggle", () => {
    expect(resolveGstRate({ item_tax_rate: '{"Australia GST - AF": 10}' })).toBeCloseTo(0.1)
  })
  it("uses the template name when no rate is sent", () => {
    expect(resolveGstRate({ item_tax_template: "Australia GST - AF" })).toBeCloseTo(0.1)
    expect(resolveGstRate({ item_tax_template: "GST Free Australia - AF" })).toBe(0)
  })
  it("shows any percentage", () => {
    expect(formatItemTaxRate({ item_tax_rate: '{"A": 5}' })).toBe("5%")
    expect(formatItemTaxRate({ gst_rate: 12.5 })).toBe("12.5%")
    expect(formatItemTaxRate({ tax_rate: 15 })).toBe("15%")
    expect(formatItemTaxRate({ gst_rate: 0.1 })).toBe("10%")
    expect(formatItemTaxRate({ gst_rate: 1 })).toBe("1%")
  })
  it("shows N/A for missing, malformed or negative values", () => {
    expect(formatItemTaxRate({ item_tax_rate: "{oops" })).toBe("N/A")
    expect(formatItemTaxRate({ gst_rate: -5 })).toBe("N/A")
  })
})
