/**
 * OrderIT settings drive product API flags (in stock only, recommended sort).
 * Fetched before product APIs and merged in one place to avoid duplication.
 */

import { apiClient, ApiError } from "./client"

const ORDERIT_SETTINGS_PATH =
  "/api/method/prosessed_orderit.orderit_app.apis.orderit_settings.get_orderit_settings"

export type OrderitSettings = {
  show_in_stock_only?: number | string | boolean
  recommended_priority_sort?: number | string | boolean
  [key: string]: unknown
}

const isTruthyOne = (v: unknown): boolean =>
  v === 1 || v === "1" || v === true

const requestOrderitSettings = () =>
  apiClient.request<{ message?: OrderitSettings } | OrderitSettings>(ORDERIT_SETTINGS_PATH, {
    method: "GET",
  })

const parseOrderitSettingsResponse = (
  response: { message?: OrderitSettings } | OrderitSettings
): OrderitSettings | null => {
  const msg = (response as { message?: OrderitSettings })?.message
  return msg && typeof msg === "object"
    ? (msg as OrderitSettings)
    : (response as OrderitSettings) && typeof response === "object" && !Array.isArray(response)
      ? (response as OrderitSettings)
      : null
}

/**
 * Validate session on app load. Returns false when the API responds with 401.
 */
export const validateOrderitSession = async (): Promise<boolean> => {
  try {
    await requestOrderitSettings()
    return true
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return false
    return true
  }
}

const SETTINGS_TTL_MS = 60_000
let settingsCache: { value: OrderitSettings | null; at: number } | null = null
let settingsInFlight: Promise<OrderitSettings | null> | null = null
let settingsGeneration = 0

/** Settings belong to one customer's company, so logout must drop them. */
export const resetOrderitSettingsCache = () => {
  settingsGeneration += 1
  settingsCache = null
  settingsInFlight = null
}

/**
 * Fetch OrderIT settings before product APIs.
 * Short TTL + in-flight dedupe so catalogue/tagged/most-bought don't triple the call.
 */
export const fetchOrderitSettings = async (): Promise<OrderitSettings | null> => {
  const now = Date.now()
  if (settingsCache && now - settingsCache.at < SETTINGS_TTL_MS) {
    return settingsCache.value
  }
  if (settingsInFlight) return settingsInFlight

  const generation = settingsGeneration
  const request = (async () => {
    try {
      const response = await requestOrderitSettings()
      const value = parseOrderitSettingsResponse(response)
      // A reply that arrives after logout must not fill the next session's cache.
      if (generation === settingsGeneration) settingsCache = { value, at: Date.now() }
      return value
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) throw err
      return null
    } finally {
      if (generation === settingsGeneration) settingsInFlight = null
    }
  })()

  settingsInFlight = request
  return request
}

export type ProductRequestExtras = {
  inStockOnly?: 0 | 1
  sortByRecommended?: 0 | 1
  sortByQty?: "asc" | "desc"
}

/**
 * Merge settings into a POST JSON body used by listing/search/most-bought APIs.
 */
export const mergeOrderitIntoBody = (
  body: Record<string, unknown>,
  settings: OrderitSettings | null,
  opts?: {
    inStockOnlyOverride?: boolean | null
    sortByQty?: "asc" | "desc"
  }
): Record<string, unknown> => {
  const out = { ...body }
  const priceSort =
    opts?.sortByQty === "asc" || opts?.sortByQty === "desc" ? opts.sortByQty : null

  if (priceSort) {
    out.sortByQty = priceSort
    delete (out as { sortByRecommended?: unknown }).sortByRecommended
  } else if (settings && isTruthyOne(settings.recommended_priority_sort)) {
    out.sortByRecommended = 1
  }

  if (settings && isTruthyOne(settings.show_in_stock_only)) {
    if (opts?.inStockOnlyOverride === false) {
      out.inStockOnly = 0
    } else {
      out.inStockOnly = 1
    }
  } else if (opts?.inStockOnlyOverride === true) {
    out.inStockOnly = 1
  } else if (opts?.inStockOnlyOverride === false) {
    out.inStockOnly = 0
  }

  return out
}

/**
 * Append OrderIT flags to URLSearchParams for GET product endpoints (e.g. tagged items).
 */
export const appendOrderitToSearchParams = (
  params: URLSearchParams,
  settings: OrderitSettings | null,
  opts?: {
    inStockOnlyOverride?: boolean | null
    sortByQty?: "asc" | "desc"
  }
): URLSearchParams => {
  const priceSort =
    opts?.sortByQty === "asc" || opts?.sortByQty === "desc" ? opts.sortByQty : null
  if (priceSort) {
    params.set("sortByQty", priceSort)
  } else if (settings && isTruthyOne(settings.recommended_priority_sort)) {
    params.set("sortByRecommended", "1")
  }

  if (settings && isTruthyOne(settings.show_in_stock_only)) {
    if (opts?.inStockOnlyOverride !== false) {
      params.set("inStockOnly", "1")
    }
  } else if (opts?.inStockOnlyOverride === true) {
    params.set("inStockOnly", "1")
  }

  return params
}
