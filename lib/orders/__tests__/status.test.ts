import { describe, expect, it } from "vitest"
import {
  getHeadline,
  hasInvoiceStatus,
  mapWorkflowToMyOrderStatus,
  trackReached,
} from "@/features/orders/my-orders-status"
import { adaptOrderDetailsIntoMyOrder, adaptSalesOrderListRow } from "@/features/orders/my-orders-adapter"
import { parseMyOrdersFiltersFromSearchParams } from "@/features/orders/my-orders-filters"
import { statusLabel } from "@/features/orders/my-orders-types"

describe("BUG-30: statuses come from the server", () => {
  it.each([
    "Cancelled",
    "Not Delivered",
    "Partially Delivered",
    "To Deliver and Bill",
    "Rejected",
    "On Hold",
    "Closed",
  ])("shows %s as sent", (raw) => {
    const status = mapWorkflowToMyOrderStatus(raw)
    expect(status).toBe(raw)
    expect(statusLabel(status)).toBe(raw)
    expect(hasInvoiceStatus(status)).toBe(false)
    expect(trackReached(status)).toBe(1)
    const order = adaptSalesOrderListRow({ name: "SO-1", workflow_state: raw })
    expect(getHeadline(order).title).toBe(raw)
  })

  it("keeps the portal's own statuses, ignoring case", () => {
    expect(mapWorkflowToMyOrderStatus("delivered")).toBe("Delivered")
    expect(mapWorkflowToMyOrderStatus(" Order Confirmed ")).toBe("Order Confirmed")
    expect(mapWorkflowToMyOrderStatus("Completed")).toBe("Delivered")
  })

  it("keeps the list status when the detail has no workflow field", () => {
    const base = adaptSalesOrderListRow({ name: "SO-1", workflow_state: "Invoiced" })
    expect(adaptOrderDetailsIntoMyOrder(base, { order_items: [] }).status).toBe("Invoiced")
  })

  it("accepts a server status in the URL filter", () => {
    const f = parseMyOrdersFiltersFromSearchParams(new URLSearchParams("status=Cancelled,Delivered"))
    expect(f.statuses).toEqual(["Cancelled", "Delivered"])
  })
})
