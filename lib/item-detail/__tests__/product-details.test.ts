import { describe, expect, it } from "vitest"
import {
  buildProductDetailRows,
  formatItemPackSize,
  formatItemTaxRate,
} from "@/lib/item-detail/product-details"

describe("formatItemTaxRate", () => {
  it("shows a zero item tax rate as 0%", () => {
    expect(
      formatItemTaxRate({
        item_tax_template: "GST Free Australia - AF",
        item_tax_rate: '{"Australia GST - AF": 0.0}',
      })
    ).toBe("0%")
  })

  it("shows a 10 percent item tax rate as 10%", () => {
    expect(
      formatItemTaxRate({
        item_tax_rate: '{"Australia GST - AF": 10}',
      })
    ).toBe("10%")
  })

  it("shows N/A when no tax rate is available", () => {
    expect(formatItemTaxRate({})).toBe("N/A")
  })
})

describe("formatItemPackSize", () => {
  it("shows stock units contained in the default selling unit", () => {
    expect(
      formatItemPackSize({
        stock_uom: "Unit",
        default_sales_uom: "Carton",
        default_sales_uom_conversion_factor: 12,
      })
    ).toBe("12 Unit per Carton")
  })

  it("follows the selected unit of measurement", () => {
    expect(
      formatItemPackSize(
        {
          stock_uom: "Kg",
          default_sales_uom: "Kg",
          uoms: [
            { uom: "Kg", conversion_factor: 1 },
            { uom: "Pallette", conversion_factor: 1200 },
          ],
        },
        "Pallette"
      )
    ).toBe("1200 Kg per Pallette")
  })
})

describe("buildProductDetailRows", () => {
  it("shows a dash when the item has no brand", () => {
    const rows = buildProductDetailRows({
      item_code: "1104",
      brand: null,
      stock_uom: "Unit",
      default_sales_uom: "Carton",
      default_sales_uom_conversion_factor: 12,
    })

    expect(rows).toEqual([
      { label: "Item code", value: "1104" },
      { label: "Brand", value: "-" },
      { label: "Tax rate", value: "N/A" },
      { label: "Pack size", value: "12 Unit per Carton" },
      { label: "Selling unit", value: "Carton" },
    ])
  })
})

describe("formatItemPackSize same unit", () => {
  it("shows only the quantity and unit when conversion is 1", () => {
    expect(
      formatItemPackSize(
        {
          stock_uom: "Kg",
          default_sales_uom: "Kg",
          uoms: [{ uom: "Kg", conversion_factor: 1 }],
        },
        "Kg"
      )
    ).toBe("1 Kg")
  })

  it("shows the unit name when conversion is 1", () => {
    expect(
      formatItemPackSize(
        {
          stock_uom: "Unit",
          default_sales_uom: "Unit",
          uoms: [{ uom: "Unit", conversion_factor: 1 }],
        },
        "Unit"
      )
    ).toBe("1 Unit")
  })
})
