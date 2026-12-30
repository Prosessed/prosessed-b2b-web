import { describe, expect, it } from "vitest"
import {
  formatOrderByLine,
  unwrapSummary,
  type CustomerOrderSummary,
} from "@/lib/api/customer-summary"

const sampleDelivery: CustomerOrderSummary = {
  customer_id: "Aditya Testing",
  delivery: {
    next_delivery_date: "2026-12-11",
    order_deadline: "2026-12-09T16:00:00+11:00",
    delivery_lead_time_days: 1,
    delivery_lead_time_source: "default",
    order_cutoff_time: "16:00:00",
    company_timezone: "Australia/Sydney",
  },
}

describe("formatOrderByLine", () => {
  it("formats the deadline and next delivery in the company timezone", () => {
    expect(formatOrderByLine(sampleDelivery)).toBe(
      "4:00 pm Wed for Fri 11 Dec delivery"
    )
  })

  it("uses the documented Adelaide sample", () => {
    expect(
      formatOrderByLine({
        delivery: {
          next_delivery_date: "2026-12-31",
          order_deadline: "2026-12-23T17:00:00+10:30",
          order_cutoff_time: "17:00:00",
          company_timezone: "Australia/Adelaide",
        },
      })
    ).toBe("5:00 pm Wed for Thu 31 Dec delivery")
  })

  it("falls back to the cutoff clock when the deadline is missing", () => {
    expect(
      formatOrderByLine({
        delivery: {
          next_delivery_date: "2026-12-11",
          order_cutoff_time: "16:00:00",
          company_timezone: "Australia/Sydney",
        },
      })
    ).toBe("4:00 pm for Fri 11 Dec delivery")
  })
})

describe("unwrapSummary", () => {
  it("reads delivery from the documented Frappe envelope", () => {
    const summary = unwrapSummary({
      message: {
        success: true,
        message: "Customer order summary retrieved successfully.",
        data: sampleDelivery,
      },
    })

    expect(summary?.delivery?.next_delivery_date).toBe("2026-12-11")
    expect(formatOrderByLine(summary)).toBe("4:00 pm Wed for Fri 11 Dec delivery")
  })
})
