import { normalizeItemCode } from "@/lib/cart/utils"
import { ApiError, apiClient } from "./client"

export type SavedListKind = "wishlist" | "save_for_later"
export type SavedListAction = "add" | "remove"

export type SavedListUom = {
  uom: string
  conversion_factor?: number | null
  price_list_rate?: number | null
  list_price_rate?: number | null
  has_volume_break?: number | boolean | null
  pricing_rules?: unknown[]
  actual_qty_based_on_uom?: number | null
  projected_qty_based_on_uom?: number | null
  reserved_qty_based_on_uom?: number | null
}

export type SavedListItem = {
  item_code: string
  item_name: string
  image?: string[] | string | null
  warehouse?: string | null
  price_list_rate?: number | null
  /** Cart-line fields returned by get_save_for_later. */
  rate?: number | null
  net_rate?: number | null
  uom?: string | null
  stock_uom?: string | null
  item_group?: string | null
  brand?: string | null
  uoms?: SavedListUom[] | null
  default_sales_uom?: string | null
  default_sales_uom_conversion_factor?: number | null
  actual_qty_based_on_default_sales_uom?: number | null
  projected_qty_based_on_default_sales_uom?: number | null
  tags?: string | null
  cart_data?: Record<string, unknown> | null
  previously_bought_items?: unknown[] | null
  has_discount?: boolean | null
}

export type SavedListPriceMargin = {
  price_margin?: number | null
  is_custom_price?: number | null
}

export type SavedListPagination = {
  total_records: number
  page_size: number
  current_page: number
  total_pages: number
  has_next_page: boolean
  has_previous_page: boolean
  start_index: number
  end_index: number
}

export type SavedListPage = {
  items: SavedListItem[]
  customer_price_margin: SavedListPriceMargin | null
  pagination: SavedListPagination
}

export type SavedListSnapshot = {
  items: SavedListItem[]
  totalRecords: number
  customerPriceMargin: SavedListPriceMargin | null
}

export type SavedListUpdate = {
  customer_id: string
  item_code: string
  action: SavedListAction
  total_items: number
}

type FetchSavedListArgs = {
  kind: SavedListKind
  customerId: string
  warehouse?: string | null
}

const ENDPOINT_PREFIX =
  "/api/method/prosessed_orderit.orderit_app.apis.customer.external.wishlist"
const MAX_PAGE_SIZE = 100
const MAX_PAGES = 50

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null

const toNumber = (value: unknown, fallback = 0): number => {
  const parsed = Number(value)
  return value != null && Number.isFinite(parsed) ? parsed : fallback
}

const isSavedListPayload = (value: Record<string, unknown> | null): value is Record<string, unknown> =>
  Boolean(
    value &&
      (Array.isArray(value.items) ||
        asRecord(value.pagination) ||
        "total_items" in value ||
        (typeof value.item_code === "string" && typeof value.action === "string"))
  )

/**
 * Accepts the documented `{ success, message, data }` body and the Frappe
 * `{ message: { items, pagination } }` body the server actually returns.
 */
export const unwrapSavedListResponse = (response: unknown): Record<string, unknown> => {
  const root = asRecord(response)
  const wrapped = asRecord(root?.message)
  const hasStatus = (value: Record<string, unknown> | null) =>
    Boolean(value && ("success" in value || "error_code" in value))
  const body = hasStatus(root) ? root : hasStatus(wrapped) ? wrapped : root

  if (!body) throw new ApiError(502, "Unexpected response from the server.")

  if (body.success === false || body.success === 0 || typeof body.error_code === "string") {
    throw new ApiError(
      400,
      typeof body.message === "string" && body.message ? body.message : "Request failed.",
      typeof body.error_code === "string" ? body.error_code : undefined
    )
  }

  const data = asRecord(body.data)
  if (data) return data

  const payload = [wrapped, root].find(isSavedListPayload)
  if (payload) return payload

  throw new ApiError(502, "Unexpected response from the server.")
}

export const parseSavedListPage = (response: unknown): SavedListPage => {
  const data = unwrapSavedListResponse(response)
  const rawItems = Array.isArray(data.items) ? data.items : []
  const items = rawItems.filter((row): row is SavedListItem => {
    const item = asRecord(row)
    return typeof item?.item_code === "string" && item.item_code.trim() !== ""
  })
  const pagination = asRecord(data.pagination) ?? {}

  return {
    items,
    customer_price_margin: asRecord(data.customer_price_margin) as SavedListPriceMargin | null,
    pagination: {
      total_records: toNumber(pagination.total_records, items.length),
      page_size: toNumber(pagination.page_size, MAX_PAGE_SIZE),
      current_page: toNumber(pagination.current_page, 1),
      total_pages: toNumber(pagination.total_pages),
      has_next_page: pagination.has_next_page === true,
      has_previous_page: pagination.has_previous_page === true,
      start_index: toNumber(pagination.start_index),
      end_index: toNumber(pagination.end_index),
    },
  }
}

const postSavedList = (method: string, body: Record<string, unknown>, quiet = false) =>
  apiClient.request<unknown>(`${ENDPOINT_PREFIX}.${method}`, {
    method: "POST",
    body: JSON.stringify(body),
    quiet,
  })

export const fetchSavedListPage = async ({
  kind,
  customerId,
  warehouse,
  page,
  pageSize = MAX_PAGE_SIZE,
}: FetchSavedListArgs & { page: number; pageSize?: number }): Promise<SavedListPage> => {
  const response = await postSavedList(
    `get_${kind}`,
    {
      customer_id: customerId,
      page,
      page_size: Math.min(Math.max(1, pageSize), MAX_PAGE_SIZE),
      ...(warehouse ? { warehouse } : {}),
    },
    true
  )
  return parseSavedListPage(response)
}

/** Load every page so membership checks cover the whole list. */
export const fetchSavedList = async (args: FetchSavedListArgs): Promise<SavedListSnapshot> => {
  const items: SavedListItem[] = []
  const seen = new Set<string>()
  let warehouse = args.warehouse
  let totalRecords = 0
  let customerPriceMargin: SavedListPriceMargin | null = null

  for (let page = 1; page <= MAX_PAGES; page += 1) {
    let result: SavedListPage
    try {
      result = await fetchSavedListPage({ ...args, warehouse, page })
    } catch (error) {
      const unknownWarehouse =
        page === 1 && Boolean(warehouse) && error instanceof ApiError && error.code === "NOT_FOUND"
      if (!unknownWarehouse) throw error
      warehouse = null
      result = await fetchSavedListPage({ ...args, warehouse, page })
    }

    if (page === 1) {
      totalRecords = result.pagination.total_records
      customerPriceMargin = result.customer_price_margin
    }

    for (const item of result.items) {
      const key = normalizeItemCode(item.item_code)
      if (seen.has(key)) continue
      seen.add(key)
      items.push(item)
    }

    if (!result.pagination.has_next_page || result.pagination.current_page !== page) break
  }

  return { items, totalRecords, customerPriceMargin }
}

export const updateSavedList = async ({
  kind,
  customerId,
  itemCode,
  action,
}: {
  kind: SavedListKind
  customerId: string
  itemCode: string
  action: SavedListAction
}): Promise<SavedListUpdate> => {
  const response = await postSavedList(`update_${kind}`, {
    customer_id: customerId,
    item_code: itemCode,
    action,
  })
  try {
    return unwrapSavedListResponse(response) as unknown as SavedListUpdate
  } catch (error) {
    // A 200 without an explicit failure means the update was applied.
    if (error instanceof ApiError && error.status === 502 && asRecord(response)) {
      return { customer_id: customerId, item_code: itemCode, action, total_items: 0 }
    }
    throw error
  }
}

/** True when retrying will not help: no access, disabled list, or the API is not deployed. */
export const isSavedListUnavailable = (error: unknown): boolean => {
  if (!(error instanceof ApiError)) return false
  if (error.code) {
    return (
      error.code === "PERMISSION_DENIED" ||
      error.code === "NOT_FOUND" ||
      error.code === "VALIDATION_ERROR" ||
      error.code === "CONFIGURATION_ERROR"
    )
  }
  return error.status === 403 || error.status === 404 || error.status === 417
}

export const getSavedListErrorMessage = (error: unknown, fallback: string): string => {
  if (error instanceof ApiError) {
    if (error.status === 401 || (error.status === 403 && !error.code)) {
      return "Your session has expired. Please sign in again."
    }
    if (error.code && error.message) return error.message
    return fallback
  }
  return error instanceof Error && error.message ? error.message : fallback
}

/** Default unit and its price for adding a saved item to the cart. */
export const resolveSavedItemPricing = (
  item: SavedListItem
): { uom: string; rate: number } => {
  const uoms = Array.isArray(item.uoms) ? item.uoms.filter((row) => row?.uom) : []
  const fallbackUom = [item.default_sales_uom, item.uom, item.stock_uom]
    .map((value) => String(value ?? "").trim())
    .find(Boolean) ?? ""
  const preferred = fallbackUom.toLowerCase()
  const match = uoms.find((row) => row.uom.trim().toLowerCase() === preferred)
  const ordered = match ? [match, ...uoms.filter((row) => row !== match)] : uoms
  const priced = ordered.find((row) => toNumber(row.price_list_rate) > 0)

  const uom = (priced ?? ordered[0])?.uom || fallbackUom
  // Same precedence as the catalogue card adapter: selling rate, then list rate.
  const rate =
    [item.rate, item.net_rate, item.price_list_rate, priced?.price_list_rate]
      .map((value) => toNumber(value))
      .find((value) => value > 0) ?? 0
  return { uom, rate }
}
