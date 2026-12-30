import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  myOrdersFiltersToQuery,
  parseMyOrdersFiltersFromSearchParams,
} from "@/features/orders/my-orders-filters"
import { createDebouncer } from "@/lib/orders/debouncer"
import { getDateRangeError, getStatementRangeError } from "@/lib/orders/date-range"

const parse = (q: string) => parseMyOrdersFiltersFromSearchParams(new URLSearchParams(q))

describe("BUG-17: order search", () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it("keeps spaces through the URL", () => {
    const filters = { ...parse(""), q: "milk " }
    expect(parseMyOrdersFiltersFromSearchParams(myOrdersFiltersToQuery(filters)).q).toBe("milk ")
  })

  it("does not fire after being cancelled", () => {
    const run = vi.fn()
    const d = createDebouncer(run, 160)
    d.call("abc")
    d.cancel()
    vi.advanceTimersByTime(500)
    expect(run).not.toHaveBeenCalled()
  })

  it("hands a pending value to the caller so it is not lost or re-applied", () => {
    const run = vi.fn()
    const d = createDebouncer(run, 160)
    d.call("abc")
    expect(d.take()).toBe("abc")
    vi.advanceTimersByTime(500)
    expect(run).not.toHaveBeenCalled()
    expect(d.take()).toBeUndefined()
  })
})

describe("BUG-24: date range", () => {
  it("rejects a reversed range, even by one day", () => {
    expect(getDateRangeError("2026-12-30", "2026-12-29")).toBe("From date must be on or before To date")
  })

  it("accepts same day and open ends", () => {
    expect(getDateRangeError("2026-12-30", "2026-12-30")).toBeNull()
    expect(getDateRangeError("", "2026-12-30")).toBeNull()
  })

  it("ignores malformed dates from the URL", () => {
    const f = parse("from=abc&to=2026-13-45")
    expect(f.from).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(f.to).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
})

describe("BUG-26: statement range", () => {
  it("validates before anything is requested", () => {
    expect(getStatementRangeError("", "2026-12-01")).toBe("Please select both start and end dates")
    expect(getStatementRangeError("2026-12-30", "2026-12-01")).toBe("Start date must be before end date")
    expect(getStatementRangeError("2026-12-01", "2026-12-01")).toBeNull()
  })
})
