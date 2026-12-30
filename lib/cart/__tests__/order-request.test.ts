import { beforeEach, describe, expect, it, vi } from "vitest"

const { request } = vi.hoisted(() => ({
  request: vi.fn(async () => ({ status: "success", message: "ok" })),
}))
vi.mock("@/lib/api/client", () => ({ apiClient: { request }, getApiBaseUrl: () => "" }))

import { createSalesOrderFromCart, modifyCart } from "@/lib/api/cart"
const user = { customerId: "C1", companyName: "Co" } as never

const sentBody = () =>
  JSON.parse((request.mock.calls.at(-1) as unknown as [string, { body: string }])[1].body)

describe("order requests", () => {
  beforeEach(() => request.mockClear())

  it("BUG-09 sends the purchase order number", async () => {
    await createSalesOrderFromCart(
      { quotation_id: "Q1", delivery_date: "2027-01-01", po_no: " PO-1 " },
      user
    )
    expect(sentBody().po_no).toBe("PO-1")
  })

  it("BUG-32 does not ask the server to ignore a frozen customer", async () => {
    await createSalesOrderFromCart({ quotation_id: "Q1", delivery_date: "2027-01-01" }, user)
    expect(sentBody()).not.toHaveProperty("ignore_frozen_customer")
    await modifyCart({ quotation_id: "Q1", delete_item: { item_id: "l1" } }, user)
    expect(sentBody()).not.toHaveProperty("ignore_frozen_customer")
  })
})
