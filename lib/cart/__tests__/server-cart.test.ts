import { describe, expect, it, vi } from "vitest"

const { request, ApiError } = vi.hoisted(() => ({
  request: vi.fn(),
  ApiError: class extends Error {
    constructor(public status: number, message: string) {
      super(message)
    }
  },
}))
vi.mock("@/lib/api/client", () => ({ apiClient: { request }, getApiBaseUrl: () => "", ApiError }))

import { getFullCart } from "@/lib/api/cart"
import { normalizeItemCode } from "@/lib/cart/utils"
import {
  cartSummary,
  deleteCartLines,
  isQuotationGone,
  keepUnsavedLines,
  localCartTotals,
  readServerCart,
} from "@/lib/cart/server-cart"

const gone = () => new ApiError(417, "Quotation not found")

describe("BUG-35 an emptied quotation", () => {
  it("is not retried", async () => {
    request.mockReset().mockRejectedValue(gone())
    await expect(getFullCart("Q1", "C1", { customerId: "C1" } as never)).rejects.toThrow(
      "Quotation not found"
    )
    expect(request).toHaveBeenCalledTimes(1)
  })

  it("is recognised, unlike other failures", () => {
    expect(isQuotationGone(gone())).toBe(true)
    expect(isQuotationGone(new Error("Quotation SAL-QTN-1 does not exist"))).toBe(true)
    expect(isQuotationGone(new Error("Item not found"))).toBe(false)
    expect(isQuotationGone(new ApiError(417, "Server is busy"))).toBe(false)
  })

  it("is read again without the id", async () => {
    const read = vi.fn(async (id?: string) => {
      if (id) throw gone()
      return null
    })
    expect(await readServerCart(read, "Q1")).toEqual({ cart: null, gone: true })
    expect(read.mock.calls).toEqual([["Q1"], [undefined]])
  })

  it("counts as empty when the second read also says so", async () => {
    const read = async () => {
      throw gone()
    }
    expect(await readServerCart(read, "Q1")).toEqual({ cart: null, gone: true })
  })

  it("passes other errors on", async () => {
    const read = async () => {
      throw new ApiError(500, "boom")
    }
    await expect(readServerCart(read, "Q1")).rejects.toThrow("boom")
  })

  it("keeps only unsaved lines, as new ones", () => {
    const cart = {
      name: "Q1",
      items: [
        { name: "l1", item_code: "OLD", amount: 5 },
        { name: "l2", item_code: "NEW", amount: 7 },
      ],
    }
    expect(keepUnsavedLines(cart, new Set([normalizeItemCode("NEW")]))?.items).toEqual([
      { name: "optimistic-NEW", item_code: "NEW", amount: 7 },
    ])
    expect(keepUnsavedLines(cart, new Set())).toBeNull()
  })
})

describe("BUG-16 cart totals", () => {
  it("never pairs a local total with the server's old GST", () => {
    const stale: { total_taxes_and_charges: number } = { total_taxes_and_charges: 1.51 }
    const local = localCartTotals([{ amount: 13.96 }])
    expect(cartSummary(Object.assign(stale, local), 0)).toEqual({
      subtotal: 13.96,
      gst: null,
      total: 13.96,
    })
  })
  it("derives GST from a reply that only has totals", () => {
    const summary = cartSummary({ total: 13.96, grand_total: 15.36 }, 0)
    expect(summary.gst).toBeCloseTo(1.4)
  })
  it("uses the server's figures when complete", () => {
    expect(
      cartSummary({ total: 10, grand_total: 11, total_taxes_and_charges: 1 }, 0)
    ).toEqual({ subtotal: 10, gst: 1, total: 11 })
  })
})

describe("Clear cart", () => {
  it("reports deletes the server refused", async () => {
    const del = vi.fn(async (id: string) => {
      if (id === "l2") throw new ApiError(500, "refused")
      if (id === "l3") throw gone()
    })
    expect(await deleteCartLines(["l1", "l2", "l3"], del)).toBe(1)
    expect(del).toHaveBeenCalledTimes(3)
  })
})
