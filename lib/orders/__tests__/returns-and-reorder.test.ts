import { describe, expect, it } from "vitest"
import { buyAgainMessage } from "@/lib/orders/buy-again"
import { clampQuantity, getReturnDateError } from "@/lib/orders/quantity"
import { buildReturnPrefill } from "@/lib/orders/return-prefill"

describe("BUG-18: buy it again", () => {
  it("reports what was added and what was skipped", () => {
    expect(buyAgainMessage(1, ["Banana", "Cherry"])).toBe(
      "1 item added to cart. Skipped (no price): Banana, Cherry"
    )
    expect(buyAgainMessage(2, [])).toBe("2 items added to cart")
    expect(buyAgainMessage(0, ["Banana"])).toBe("Nothing added. These items have no price: Banana")
  })
})

describe("BUG-23: quantity and date limits", () => {
  it("keeps whole numbers from 1 to the limit", () => {
    expect(clampQuantity(99999999)).toBe(99999)
    expect(clampQuantity(0)).toBe(1)
    expect(clampQuantity(-5)).toBe(1)
    expect(clampQuantity(2.9)).toBe(2)
    expect(clampQuantity(NaN)).toBe(1)
    expect(clampQuantity(50, 12)).toBe(12)
  })

  it("rejects an empty or future return date", () => {
    expect(getReturnDateError("", "2026-12-30")).toBe("Date of request is required.")
    expect(getReturnDateError("2030-01-01", "2026-12-30")).toBe("Date of request cannot be in the future.")
    expect(getReturnDateError("2026-12-30", "2026-12-30")).toBeNull()
  })
})

describe("BUG-25: return form prefill", () => {
  it("maps order lines at ordered quantity, merging repeats", () => {
    const prefill = buildReturnPrefill({
      order_id: "SO-1",
      invoices: [{ name: "INV-1" }],
      order_items: [
        { item_code: "A", item_name: "Apple", qty: 3, uom: "Carton", rate: 10 },
        { item_code: "A", item_name: "Apple", qty: 1, uom: "Carton", rate: 0 },
        { item_code: "B", qty: 2.5, stock_uom: "Kg" },
      ],
    })
    expect(prefill.invoiceNo).toBe("INV-1")
    expect(prefill.lines).toEqual([
      { item_code: "A", item_name: "Apple", quantity: 4, orderedQty: 4, uom: "Carton" },
      { item_code: "B", item_name: "B", quantity: 2, orderedQty: 2, uom: "Kg" },
    ])
  })

  it("returns nothing for an error payload and no invoice when there are several", () => {
    expect(buildReturnPrefill({ status: "error" }).lines).toEqual([])
    expect(buildReturnPrefill(null).lines).toEqual([])
    expect(buildReturnPrefill({ invoices: [{ name: "1" }, { name: "2" }] }).invoiceNo).toBe("")
  })
})
