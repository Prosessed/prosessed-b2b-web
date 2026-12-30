import { describe, expect, it } from "vitest"
import {
  zeroPriceLines,
  lineUpdateForSync,
  mergeCartItems,
  mergeCartResponse,
  parseQtyInput,
  resolveLineRate,
  resolveOrderAgainRow,
  shouldKeepLocalCart,
  zeroPriceNotice,
} from "@/lib/cart/rules"

const product = {
  default_sales_uom: "Carton",
  price_list_rate: 60.48,
  uoms: [
    { uom: "Carton", price_list_rate: 60.48 },
    { uom: "Unit", price_list_rate: 5.04 },
    { uom: "Pallet", price_list_rate: 0 },
  ],
}

describe("BUG-02 resolveLineRate", () => {
  it("prices the unit passed in, not the selected one", () => {
    expect(resolveLineRate(product, "Unit", 1)).toBe(5.04)
    expect(resolveLineRate(product, "carton", 1)).toBe(60.48)
  })
  it("never borrows the default price for another unit", () => {
    expect(resolveLineRate(product, "Pallet", 1)).toBe(0)
  })
  it("uses the product price when there are no unit rows", () => {
    expect(resolveLineRate({ price_list_rate: 7 }, "Unit", 3)).toBe(7)
  })
  it("applies quantity tiers", () => {
    const tiered = {
      ...product,
      quantity_pricing: {
        enabled: 1,
        uoms: [{ uom: "Unit", base_rate: 5, tiers: [{ min_qty: 10, rate: 4 }] }],
      },
    }
    expect(resolveLineRate(tiered, "Unit", 9)).toBe(5)
    expect(resolveLineRate(tiered, "Unit", 10)).toBe(4)
  })
})

describe("BUG-03 resolveOrderAgainRow", () => {
  it("returns a price and unit from the same unit row", () => {
    const row = {
      item_code: "P-05445",
      stock_uom: "Unit",
      default_sales_uom: "Carton",
      price_list_rate: 60.48,
      uoms: product.uoms,
    }
    expect(resolveOrderAgainRow(row)).toEqual({ rate: 60.48, uom: "Carton" })
  })
  it("uses the stock unit price for the stock unit", () => {
    expect(
      resolveOrderAgainRow({ stock_uom: "Unit", uoms: [{ uom: "Unit", price_list_rate: 5.04 }] })
    ).toEqual({ rate: 5.04, uom: "Unit" })
  })
})

describe("one unit per item", () => {
  const line = { item_code: "A", qty: 2, rate: 60, uom: "Carton", warehouse: "W" }
  it("sums repeat adds of the same unit", () => {
    expect(mergeCartItems([line, { ...line, qty: 1 }])).toEqual([{ ...line, qty: 3 }])
  })
  it("replaces the line when the unit changes", () => {
    const unit = { ...line, qty: 1, rate: 5, uom: "Unit" }
    expect(mergeCartItems([line, unit])).toEqual([unit])
  })
})

describe("BUG-01 / BUG-02 lineUpdateForSync", () => {
  const server = { qty: 2, uom: "Carton", rate: 60, warehouse: "W" }
  it("sends no rate for a quantity-only change, so the server prices it", () => {
    expect(lineUpdateForSync(server, { ...server, qty: 3 })).toEqual({
      qty: 3,
      uom: "Carton",
      warehouse: "W",
    })
  })
  it("sends the new rate when the unit changes", () => {
    expect(lineUpdateForSync(server, { ...server, uom: "Unit", rate: 5 })).toMatchObject({
      uom: "Unit",
      rate: 5,
    })
  })
  it("sends a rate the shopper's screen recalculated for a tier", () => {
    expect(
      lineUpdateForSync(server, { ...server, qty: 10, rate: 50, client_rate: true })
    ).toMatchObject({ qty: 10, rate: 50 })
  })
  it("returns null when nothing changed", () => {
    expect(lineUpdateForSync(server, { ...server })).toBeNull()
  })
})

describe("zero price lines", () => {
  it("warns about them without forbidding the order", () => {
    const notice = zeroPriceNotice([
      { item_code: "A", item_name: "Monaco", rate: 0 },
      { item_code: "B", item_name: "Ghee", rate: 4 },
    ])
    expect(notice).toBe("Monaco has a $0.00 price and will be ordered at no charge. Check this is intended.")
    expect(zeroPriceNotice([{ item_code: "B", rate: 4 }])).toBeNull()
  })
})

describe("BUG-01 zeroPriceLines", () => {
  it("finds a normally priced line that came back as 0", () => {
    const zero = { item_code: "A", rate: 0, discount_percentage: 0 }
    expect(zeroPriceLines([zero, { item_code: "B", rate: 4 }])).toEqual([zero])
  })
  it("ignores free and fully discounted lines", () => {
    expect(
      zeroPriceLines([
        { item_code: "A", rate: 0, is_free_item: 1 },
        { item_code: "B", rate: 0, discount_percentage: 100 },
      ])
    ).toEqual([])
  })
})

describe("BUG-15 parseQtyInput", () => {
  it.each(["", " ", "0", "-1", "abc", "0.5"])("rejects %j", (raw) => {
    expect(parseQtyInput(raw)).toBeNull()
  })
  it("floors decimals and caps very large values", () => {
    expect(parseQtyInput("2.7")).toBe(2)
    expect(parseQtyInput("1e3")).toBe(1000)
    expect(parseQtyInput("99999999")).toBe(99999)
  })
})

describe("BUG-16 mergeCartResponse", () => {
  const full = {
    name: "Q1",
    total_taxes_and_charges: 7,
    grand_total: 80,
    items: [{ name: "l1", item_code: "A", image: "a.jpg", item_group: "Dairy" }],
  }
  it("keeps tax, image and group when the reply is a summary", () => {
    const summary = { name: "Q1", grand_total: 80, items: [{ name: "l1", item_code: "A" }] }
    expect(mergeCartResponse(full, summary)).toMatchObject({
      total_taxes_and_charges: 7,
      items: [{ image: "a.jpg", item_group: "Dairy" }],
    })
  })
  it("does not carry anything across to another quotation", () => {
    const other = { ...full, name: "Q2", items: [] }
    expect(mergeCartResponse(full, other)).toBe(other)
  })
})

describe("BUG-35 shouldKeepLocalCart", () => {
  const base = { serverHasCart: false, localHasItems: true, dirty: false, msSinceWrite: 60_000, ok: true }
  it("trusts a successful empty reply in an idle tab", () => {
    expect(shouldKeepLocalCart(base)).toBe(false)
  })
  it("keeps unsynced, just-written, or unconfirmed carts", () => {
    expect(shouldKeepLocalCart({ ...base, dirty: true })).toBe(true)
    expect(shouldKeepLocalCart({ ...base, msSinceWrite: 2000 })).toBe(true)
    expect(shouldKeepLocalCart({ ...base, ok: false })).toBe(true)
  })
})
