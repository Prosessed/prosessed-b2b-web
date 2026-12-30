import { describe, expect, it } from "vitest"
import {
  isCustomerManuallyFrozen,
  unwrapAccountStatus,
} from "@/lib/api/account-status"

describe("isCustomerManuallyFrozen", () => {
  it("treats the ERPNext Is Frozen check as frozen", () => {
    expect(isCustomerManuallyFrozen({ is_frozen: 1 })).toBe(true)
    expect(isCustomerManuallyFrozen({ is_frozen: "1" })).toBe(true)
    expect(isCustomerManuallyFrozen({ is_frozen: true })).toBe(true)
  })

  it("does not treat an open customer as frozen", () => {
    expect(isCustomerManuallyFrozen({ is_frozen: 0 })).toBe(false)
    expect(isCustomerManuallyFrozen({ is_frozen: "0" })).toBe(false)
    expect(isCustomerManuallyFrozen({ disabled: 1, is_frozen: 0 })).toBe(false)
    expect(isCustomerManuallyFrozen(null)).toBe(false)
  })

  it("reads is_frozen from the Frappe message wrapper", () => {
    const status = unwrapAccountStatus({
      message: { status: "success", customer_id: "Aditya Testing", is_frozen: 1 },
    })
    expect(isCustomerManuallyFrozen(status)).toBe(true)
  })
})
