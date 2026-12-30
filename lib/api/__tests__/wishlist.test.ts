import { beforeEach, describe, expect, it, vi } from "vitest"
import { ApiError, apiClient } from "@/lib/api/client"
import {
  fetchSavedList,
  getSavedListErrorMessage,
  isSavedListUnavailable,
  parseSavedListPage,
  resolveSavedItemPricing,
  unwrapSavedListResponse,
  updateSavedList,
  type SavedListItem,
} from "@/lib/api/wishlist"
import { deriveSavedListView } from "@/lib/wishlist/saved-list-state"

vi.mock("@/lib/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/client")>()
  return { ...actual, apiClient: { request: vi.fn() } }
})

const request = vi.mocked(apiClient.request)

const item = (code: string, extra: Partial<SavedListItem> = {}): SavedListItem => ({
  item_code: code,
  item_name: code,
  ...extra,
})

const pageResponse = (items: SavedListItem[], page: number, hasNext: boolean, total: number) => ({
  success: true,
  message: "Wishlist retrieved successfully.",
  data: {
    items,
    customer_price_margin: { price_margin: 0, is_custom_price: -1 },
    pagination: { total_records: total, current_page: page, has_next_page: hasNext },
  },
})

const sentBody = (index: number) => JSON.parse(String(request.mock.calls[index][1]?.body))

beforeEach(() => {
  request.mockReset()
})

describe("saved list API", () => {
  it("reads from the top-level data field", () => {
    const response = { success: true, message: "ok", data: { total_items: 3 } }
    expect(unwrapSavedListResponse(response)).toEqual({ total_items: 3 })
  })

  it("reads the Frappe message body returned by the server", () => {
    const page = parseSavedListPage({
      message: {
        items: [item("A")],
        customer_price_margin: { price_margin: 0, is_custom_price: -1 },
        pagination: { total_records: 1, current_page: 1, has_next_page: false },
      },
    })
    expect(page.items.map((row) => row.item_code)).toEqual(["A"])
    expect(page.pagination.total_records).toBe(1)
  })

  it("accepts a Frappe message body for updates", async () => {
    request.mockResolvedValueOnce({
      message: { customer_id: "C1", item_code: "A", action: "add", total_items: 2 },
    })
    const result = await updateSavedList({
      kind: "wishlist",
      customerId: "C1",
      itemCode: "A",
      action: "add",
    })
    expect(result.total_items).toBe(2)
  })

  it("keeps error_code on a failed success body", () => {
    expect(() =>
      unwrapSavedListResponse({ success: false, error_code: "VALIDATION_ERROR", message: "bad" })
    ).toThrow(expect.objectContaining({ code: "VALIDATION_ERROR", message: "bad" }))
  })

  it("treats an empty list as success", () => {
    const page = parseSavedListPage(pageResponse([], 1, false, 0))
    expect(page.items).toEqual([])
    expect(page.pagination.total_records).toBe(0)
  })

  it("loads every page and drops duplicates", async () => {
    request
      .mockResolvedValueOnce(pageResponse([item("A")], 1, true, 3))
      .mockResolvedValueOnce(pageResponse([], 2, true, 3))
      .mockResolvedValueOnce(pageResponse([item("a"), item("B")], 3, false, 3))

    const snapshot = await fetchSavedList({ kind: "wishlist", customerId: "C1", warehouse: "W1" })

    expect(snapshot.items.map((row) => row.item_code)).toEqual(["A", "B"])
    expect(snapshot.totalRecords).toBe(3)
    expect(request).toHaveBeenCalledTimes(3)
    expect(request.mock.calls[0][0]).toMatch(/external\.wishlist\.get_wishlist$/)
    expect(sentBody(0)).toEqual({ customer_id: "C1", page: 1, page_size: 100, warehouse: "W1" })
  })

  it("retries without the warehouse when it is unknown", async () => {
    request
      .mockRejectedValueOnce(new ApiError(404, "missing", "NOT_FOUND"))
      .mockResolvedValueOnce(pageResponse([item("A")], 1, false, 1))

    await fetchSavedList({ kind: "save_for_later", customerId: "C1", warehouse: "W1" })

    expect(sentBody(1)).toEqual({ customer_id: "C1", page: 1, page_size: 100 })
  })

  it("sends update requests to the matching list", async () => {
    request.mockResolvedValueOnce({ success: true, message: "ok", data: { total_items: 1 } })
    await updateSavedList({ kind: "save_for_later", customerId: "C1", itemCode: "A", action: "add" })
    expect(request.mock.calls[0][0]).toMatch(/update_save_for_later$/)
    expect(sentBody(0)).toEqual({ customer_id: "C1", item_code: "A", action: "add" })
  })

  it("classifies unavailable errors", () => {
    expect(isSavedListUnavailable(new ApiError(417, "x", "CONFIGURATION_ERROR"))).toBe(true)
    expect(isSavedListUnavailable(new ApiError(417, "Failed to get method"))).toBe(true)
    expect(isSavedListUnavailable(new ApiError(500, "x", "INTERNAL_ERROR"))).toBe(false)
    expect(getSavedListErrorMessage(new ApiError(401, "Not authenticated"), "fallback")).toMatch(
      /sign in again/
    )
  })
})

describe("resolveSavedItemPricing", () => {
  it("uses the default unit price", () => {
    const row = item("A", {
      price_list_rate: 0,
      default_sales_uom: "Case",
      uoms: [
        { uom: "Unit", price_list_rate: 10 },
        { uom: "Case", price_list_rate: 120 },
      ],
    })
    expect(resolveSavedItemPricing(row)).toEqual({ uom: "Case", rate: 120 })
  })

  it("reads the cart-line shape returned by save for later", () => {
    const row = item("A", { rate: 10.8, net_rate: 10.8, price_list_rate: 12, uom: "Kg", stock_uom: "Kg" })
    expect(resolveSavedItemPricing(row)).toEqual({ uom: "Kg", rate: 10.8 })
  })

  it("falls back to the list price and stock unit", () => {
    const row = item("A", { rate: 0, price_list_rate: 12, uom: "", stock_uom: "Unit" })
    expect(resolveSavedItemPricing(row)).toEqual({ uom: "Unit", rate: 12 })
  })

  it("keeps the price when no unit is given", () => {
    expect(resolveSavedItemPricing(item("A", { price_list_rate: 10 }))).toEqual({ uom: "", rate: 10 })
  })

  it("returns no price when every rate is empty", () => {
    expect(resolveSavedItemPricing(item("A", { rate: 0, uom: "Unit" }))).toEqual({ uom: "Unit", rate: 0 })
  })
})

describe("deriveSavedListView", () => {
  const snapshot = { items: [item("A"), item("B")], totalRecords: 2, customerPriceMargin: null }

  it("applies pending adds and removals", () => {
    const view = deriveSavedListView(snapshot, {
      a: { saved: false },
      c: { saved: true, placeholder: item("C") },
      d: { saved: true },
    })
    expect(view.items.map((row) => row.item_code)).toEqual(["C", "B"])
    expect([...view.codes].sort()).toEqual(["b", "c", "d"])
    expect(view.total).toBe(3)
  })
})
