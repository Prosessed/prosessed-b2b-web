import { describe, expect, it } from "vitest"
import { paidLines } from "@/lib/orders/buy-again"
import { adaptOrderDetails } from "@/features/orders/order-details-adapter"

describe("BUG-18 only lines marked free are left out", () => {
  it("keeps a $0 line that is not marked free", () => {
    const lines = [
      { code: "A", rate: 0, isFree: false },
      { code: "B", rate: 0, isFree: true },
    ]
    expect(paidLines(lines).map((l) => l.code)).toEqual(["A"])
  })
  it("reads the server's free-item mark", () => {
    const order = adaptOrderDetails({
      name: "SO-1",
      items: [
        { item_code: "A", qty: 1, rate: 0 },
        { item_code: "B", qty: 1, rate: 0, is_free_item: 1 },
      ],
    } as never)
    expect(order?.items.map((i) => i.isFree)).toEqual([false, true])
  })
})
