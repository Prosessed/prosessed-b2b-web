"use client"

import { useAuth } from "@/lib/auth/context"
import useSWR from "swr"
import { ApiError, apiClient, setApiBaseUrl } from "./client"
import { readGuestCompanyUrl } from "@/lib/company-pages"
import { SEARCH_MIN_CHARS } from "@/lib/search/constants"
import { isSearchableTerm } from "@/lib/search/searchable"
import { runFallbackSearches } from "@/lib/search/fallback"
import {
  fuzzyFallbackKeys,
  itemMatchesFuzzyQuery,
  rankSearchItems,
  searchItemFields,
} from "@/lib/search/fuzzy"
import {
  appendOrderitToSearchParams,
  fetchOrderitSettings,
  mergeOrderitIntoBody,
} from "./orderit-settings"

const isTruthyOne = (v: unknown): boolean => v === 1 || v === "1" || v === true

type WarehousesByCustomerBranchResponse = {
  filtered?: boolean
  customer_branch?: string
  default_warehouse?: string
  warehouses?: unknown[]
}

const getWarehousesByCustomerBranch = async (
  customerId: string,
  company?: string | null
) => {
  const search = new URLSearchParams({
    customer_id: customerId,
  })
  if (company) search.set("company", company)
  const response = await apiClient.request<any>(
    `/api/method/prosessed_orderit.orderit.get_warehouses_based_on_customer_branch?${search.toString()}`,
    {
      method: "GET",
    }
  )
  const raw = response?.message ?? response
  return (raw && typeof raw === "object" ? (raw as WarehousesByCustomerBranchResponse) : null) as
    | WarehousesByCustomerBranchResponse
    | null
}

export const useWarehousesByCustomerBranch = (customerIdOverride?: string | null) => {
  const { user } = useAuth()
  const customerId = customerIdOverride ?? user?.customerId ?? null

  const key = user && customerId ? ["warehousesByCustomerBranch", customerId, user.companyName, user.email] : null

  return useSWR(
    key,
    async () => {
      if (!user || !customerId) return null
      return await getWarehousesByCustomerBranch(customerId, user.companyName)
    },
    {
      revalidateOnFocus: false,
      dedupingInterval: 60_000,
    }
  )
}

export interface UseItemsParams {
  item_group?: string
  page?: number
  page_size?: number
  search_term?: string
  is_search?: boolean
  /** API sort: asc = low→high, desc = high→low (qty/price per backend) */
  sortByQty?: "asc" | "desc"
  filterByBrand?: string | string[]
  /** true = in stock only; false = include out of stock; undefined = follow OrderIT settings only */
  inStockOnly?: boolean | null
  qty?: number
  /** When false, skip the request (SWR key is null). Default true. */
  enabled?: boolean
}

export type FetchCatalogueCardPageArgs = {
  customerId: string
  companyName?: string | null
  warehouse?: string | null
  page: number
  page_size?: number
  item_group?: string
  filterByBrand?: string | string[]
  sortByQty?: "asc" | "desc"
  inStockOnly?: boolean | null
  search_term?: string
  is_search?: boolean
  qty?: number
}

/** Shared listing fetch (SWR + Top-selling parallel prefetch). */
export const fetchCatalogueCardPage = async (args: FetchCatalogueCardPageArgs) => {
  let filterByBrand: string | string[] | undefined = args.filterByBrand
  if (Array.isArray(filterByBrand) && filterByBrand.length === 0) {
    filterByBrand = undefined
  }

  const hasGroup = Boolean(args.item_group?.trim())
  const cardV3 =
    "/api/method/prosessed_orderit.orderit_app.apis.quickaccess.all_items.all_items.get_all_items_card_v3"
  const cardV2 =
    "/api/method/prosessed_orderit.orderit_app.apis.quickaccess.all_items.all_items.get_all_items_card_v2"
  const endpoint = hasGroup
    ? "/api/method/prosessed_orderit.orderit.get_items_from_item_group_vtwo"
    : cardV3

  const settings = await fetchOrderitSettings()
  const warehouse = args.warehouse || ""

  const baseBody: Record<string, unknown> = {
    item_group: hasGroup ? args.item_group : undefined,
    customer: args.customerId,
    warehouse,
    company: args.companyName,
    page: args.page || 1,
    page_size: args.page_size || 20,
    search_term: args.search_term,
    is_search: args.is_search || false,
    filterByBrand: filterByBrand,
    qty: args.qty || 1.0,
  }
  if (args.sortByQty === "asc" || args.sortByQty === "desc") {
    baseBody.sortByQty = args.sortByQty
  }
  if (args.inStockOnly === true) {
    baseBody.inStockOnly = 1
  } else if (args.inStockOnly === false) {
    baseBody.inStockOnly = 0
  }

  const body = mergeOrderitIntoBody(baseBody, settings, {
    inStockOnlyOverride:
      args.inStockOnly === true ? true : args.inStockOnly === false ? false : undefined,
    sortByQty:
      args.sortByQty === "asc" || args.sortByQty === "desc" ? args.sortByQty : undefined,
  })

  const extraParams = new URLSearchParams()
  const resolvedInStockOnly =
    args.inStockOnly === true
      ? "1"
      : args.inStockOnly === false
        ? "0"
        : settings && isTruthyOne((settings as any).show_in_stock_only)
          ? "1"
          : "0"
  extraParams.set("inStockOnly", resolvedInStockOnly)
  if (resolvedInStockOnly === "1") {
    extraParams.set("warehouse", String(warehouse || ""))
    if (!(args.sortByQty === "asc" || args.sortByQty === "desc")) {
      extraParams.set("sortByRecommended", "1")
    }
  }
  const endpointWithParams = extraParams.toString() ? `${endpoint}?${extraParams}` : endpoint
  const requestCard = (path: string) =>
    apiClient.request<any>(path, {
      method: "POST",
      body: JSON.stringify(body),
    })

  let response: any
  try {
    response = await requestCard(endpointWithParams)
  } catch (error) {
    const missingCardV3 =
      !hasGroup &&
      error instanceof ApiError &&
      (error.status === 417 || error.status === 404)
    if (!missingCardV3) throw error
    const fallback = extraParams.toString() ? `${cardV2}?${extraParams}` : cardV2
    response = await requestCard(fallback)
  }

  const raw = response?.message || response
  const items: any[] = Array.isArray(raw)
    ? raw
    : Array.isArray(raw?.items)
      ? raw.items
      : Array.isArray(raw?.data)
        ? raw.data
        : Array.isArray(raw?.item_list)
          ? raw.item_list
          : Array.isArray(response?.items)
            ? response.items
            : []
  const totalRecords =
    typeof raw?.total_records === "number"
      ? raw.total_records
      : typeof raw?.totalRecords === "number"
        ? raw.totalRecords
        : typeof response?.total_records === "number"
          ? response.total_records
          : undefined

  const page = args.page || 1
  const pageSize = args.page_size || 20
  const derivedPagination =
    typeof totalRecords === "number"
      ? {
          total_records: totalRecords,
          has_next_page: page * pageSize < totalRecords,
        }
      : undefined

  const existingMessage =
    response?.message && typeof response.message === "object" && !Array.isArray(response.message)
      ? response.message
      : undefined
  const pagination = existingMessage?.pagination ?? raw?.pagination ?? derivedPagination
  const normalizedMessage = {
    ...(existingMessage as any),
    items: existingMessage?.items ?? items,
    pagination,
    brands: existingMessage?.brands ?? raw?.brands,
  }

  return {
    ...response,
    items,
    total_records: response?.total_records ?? raw?.total_records ?? totalRecords,
    message: normalizedMessage,
  }
}

export function useItems(params: UseItemsParams) {
  const { user } = useAuth()

  const { data: warehousesData } = useWarehousesByCustomerBranch()
  // Prefer session warehouse so the catalogue key is ready as soon as auth is —
  // do not put branch-API warehouse in the SWR key (that delayed + double-fetched).
  const resolvedWarehouse =
    user?.defaultWarehouse || warehousesData?.default_warehouse || ""

  const key =
    user && params.enabled !== false
      ? ["items", "card-v3-sold", params, user.customerId]
      : null

  return useSWR(
    key,
    async () => {
      if (!user) return null
      return fetchCatalogueCardPage({
        customerId: user.customerId,
        companyName: user.companyName,
        warehouse: user.defaultWarehouse || warehousesData?.default_warehouse || resolvedWarehouse || "",
        page: params.page || 1,
        page_size: params.page_size || 20,
        item_group: params.item_group,
        filterByBrand: params.filterByBrand,
        sortByQty: params.sortByQty,
        inStockOnly: params.inStockOnly,
        search_term: params.search_term,
        is_search: params.is_search,
        qty: params.qty,
      })
    },
    {
      revalidateOnFocus: false,
      keepPreviousData: true,
    },
  )
}

export interface UseSearchParams {
  search_key: string
  page?: number
  page_size?: number
  sortByQty?: "asc" | "desc"
  inStockOnly?: boolean | null
}

const extractSearchItems = (payload: unknown): Record<string, unknown>[] => {
  if (!payload || typeof payload !== "object") return []
  const row = payload as { items?: unknown; message?: { items?: unknown } }
  if (Array.isArray(row.items)) return row.items as Record<string, unknown>[]
  if (Array.isArray(row.message?.items)) return row.message.items as Record<string, unknown>[]
  if (Array.isArray(payload)) return payload as Record<string, unknown>[]
  return []
}

const fetchSearchItemsPage = async (args: {
  term: string
  page: number
  pageSize: number
  customerId: string
  companyName?: string | null
  warehouse: string
  sortByQty?: "asc" | "desc"
  inStockOnly?: boolean | null
}) => {
  const settings = await fetchOrderitSettings()
  const baseBody: Record<string, unknown> = {
    search_key: args.term,
    customer: args.customerId,
    warehouse: args.warehouse,
    company: args.companyName,
    include_item_details: true,
    page: args.page,
    page_size: args.pageSize,
  }
  const requestBody = mergeOrderitIntoBody(baseBody, settings, {
    sortByQty: args.sortByQty,
    // Same behavior as items/most-bought: only respect in-stock when user explicitly turns it on
    inStockOnlyOverride:
      args.inStockOnly === true ? true : args.inStockOnly === false ? false : undefined,
  })

  const extraParams = new URLSearchParams()
  const resolvedInStockOnly =
    args.inStockOnly === true
      ? "1"
      : args.inStockOnly === false
        ? "0"
        : settings && isTruthyOne((settings as any).show_in_stock_only)
          ? "1"
          : "0"
  extraParams.set("inStockOnly", resolvedInStockOnly)
  if (resolvedInStockOnly === "1") {
    extraParams.set("warehouse", String(args.warehouse || ""))
    if (!(args.sortByQty === "asc" || args.sortByQty === "desc")) {
      extraParams.set("sortByRecommended", "1")
    }
  }
  const endpoint =
    extraParams.toString().length > 0
      ? `/api/method/prosessed_orderit.orderit.search_items?${extraParams}`
      : "/api/method/prosessed_orderit.orderit.search_items"

  const response = await apiClient.request<any>(endpoint, {
    method: "POST",
    body: JSON.stringify(requestBody),
  })

  const result = response?.message || response
  const items = extractSearchItems(result)
  return {
    result: result && typeof result === "object" && !Array.isArray(result) ? result : { items },
    items,
  }
}

export function useSearch(
  term: string,
  page: number = 1,
  pageSize: number = 10,
  options?: { sortByQty?: "asc" | "desc"; inStockOnly?: boolean | null }
) {
  const { user } = useAuth()
  const { data: warehousesData } = useWarehousesByCustomerBranch()
  const resolvedWarehouse =
    user?.defaultWarehouse || warehousesData?.default_warehouse || ""
  const normalizedTerm = term.trim()

  const key =
    user && normalizedTerm.length >= SEARCH_MIN_CHARS && isSearchableTerm(normalizedTerm)
      ? [
          "search",
          normalizedTerm,
          page,
          pageSize,
          user.customerId,
          options?.sortByQty,
          options?.inStockOnly,
        ]
      : null

  return useSWR(
    key,
    async () => {
      if (!user || normalizedTerm.length < SEARCH_MIN_CHARS) return null
      const warehouse =
        user.defaultWarehouse || warehousesData?.default_warehouse || resolvedWarehouse || ""

      const primary = await fetchSearchItemsPage({
        term: normalizedTerm,
        page,
        pageSize,
        customerId: user.customerId,
        companyName: user.companyName,
        warehouse,
        sortByQty: options?.sortByQty,
        inStockOnly: options?.inStockOnly,
      })

      if (primary.items.length > 0) {
        return {
          ...primary.result,
          items: rankSearchItems(primary.items, normalizedTerm),
        }
      }

      // Exact search missed. Pull a broader candidate set, then keep fuzzy matches.
      if (page !== 1) {
        return { ...primary.result, items: [] }
      }

      const seen = new Set<string>()
      const fuzzyHits: Record<string, unknown>[] = []
      await runFallbackSearches(
        fuzzyFallbackKeys(normalizedTerm),
        async (fallbackKey) => {
          const extra = await fetchSearchItemsPage({
            term: fallbackKey,
            page: 1,
            pageSize: Math.max(pageSize, 40),
            customerId: user.customerId,
            companyName: user.companyName,
            warehouse,
            sortByQty: options?.sortByQty,
            inStockOnly: options?.inStockOnly,
          })
          return extra.items
        },
        (rows) => {
          for (const item of rows) {
            const code = String(item.item_code ?? item.name ?? "").trim()
            if (!code || seen.has(code)) continue
            if (!itemMatchesFuzzyQuery(normalizedTerm, searchItemFields(item))) continue
            seen.add(code)
            fuzzyHits.push(item)
          }
          return fuzzyHits.length >= pageSize
        }
      )

      const ranked = rankSearchItems(fuzzyHits, normalizedTerm).slice(0, pageSize)
      return {
        ...primary.result,
        items: ranked,
        pagination: {
          total_records: ranked.length,
          has_next_page: false,
        },
      }
    },
    {
      revalidateOnFocus: false,
      dedupingInterval: 500, // Rate limiting: prevent too frequent requests
      revalidateIfStale: false,
    },
  )
}

/**
 * Broad Item-name matches (same idea as ERP Item list search).
 * One get_list call — fills Similar when search_items under-returns.
 * Note: concurrent get_list on PDP can 417 (rate limit); we retry instead of
 * swallowing the error as an empty list.
 */
export function useItemNameMatches(term: string, limit: number = 40) {
  const { user } = useAuth()
  const normalized = term.trim()
  const key =
    user && normalized.length >= 2
      ? ["item-name-matches", normalized.toLowerCase(), limit, user.customerId]
      : null

  return useSWR(
    key,
    async () => {
      if (!user || normalized.length < 2) return []
      const like = `%${normalized}%`
      const maxAttempts = 4
      let lastError: unknown = null
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        if (attempt > 0) {
          await new Promise((r) => setTimeout(r, 350 * attempt))
        }
        try {
          const response = await apiClient.request<{ message?: unknown } | unknown>(
            "/api/method/frappe.client.get_list",
            {
              method: "POST",
              body: JSON.stringify({
                doctype: "Item",
                // Do not request website_image — Item get_list returns 417 DataError
                fields: ["name", "item_name", "image", "item_group", "brand"],
                filters: [["disabled", "=", 0]],
                or_filters: [
                  ["item_name", "like", like],
                  ["name", "like", like],
                ],
                limit_page_length: limit,
                order_by: "modified desc",
              }),
            }
          )
          const rows =
            (response as { message?: unknown })?.message ?? response
          return Array.isArray(rows) ? rows : []
        } catch (err) {
          lastError = err
          const status = err instanceof ApiError ? err.status : 0
          // Busy / rate-limited — retry. Anything else falls through.
          if (status === 417 || status === 429 || status === 502 || status === 503) {
            continue
          }
          if (process.env.NODE_ENV === "development") {
            console.warn(
              `[Item name matches] get_list failed for "${normalized}"`,
              err
            )
          }
          return []
        }
      }
      if (process.env.NODE_ENV === "development") {
        console.warn(
          `[Item name matches] get_list exhausted retries for "${normalized}"`,
          lastError
        )
      }
      return []
    },
    {
      revalidateOnFocus: false,
      dedupingInterval: 30_000,
      revalidateIfStale: false,
      shouldRetryOnError: false,
    }
  )
}

export interface UseMostBoughtItemsParams {
  time_frame?: string
  min_purchase_count?: number
  page?: number
  page_size?: number
  sortByQty?: "asc" | "desc"
  filterByBrand?: string | string[]
  inStockOnly?: boolean | null
  warehouse?: string
}

const isUsableItemDetail = (detail: unknown): detail is Record<string, unknown> => {
  if (!detail || typeof detail !== "object" || Array.isArray(detail)) return false
  const row = detail as Record<string, unknown>
  const code = String(row.item_code ?? row.name ?? "").trim()
  const name = String(row.item_name ?? "").trim()
  return Boolean(code || name)
}

const detailFromItemDoc = (
  doc: Record<string, unknown>,
  itemCode: string
): Record<string, unknown> => {
  const code = String(doc.name ?? doc.item_code ?? itemCode).trim() || itemCode
  return {
    ...doc,
    item_code: code,
    item_name: String(doc.item_name ?? doc.name ?? code),
    image: typeof doc.image === "string" ? doc.image : undefined,
    stock_uom: String(doc.stock_uom ?? "Unit"),
    item_group: String(doc.item_group ?? ""),
    brand: String(doc.brand ?? ""),
  }
}

/**
 * Some SKUs (e.g. P-05656) crash get_item_details with HTTP 417 while still
 * existing in Item / search. Fall back so the PDP is not a hard 404.
 */
const fetchItemDetailsFallback = async (
  itemCode: string,
  user: { customerId: string; companyName?: string | null; defaultWarehouse?: string | null },
  warehouse: string
): Promise<Record<string, unknown> | null> => {
  // 1) Exact Item doc
  try {
    const response = await apiClient.request<any>("/api/method/frappe.client.get", {
      method: "POST",
      body: JSON.stringify({ doctype: "Item", name: itemCode }),
    })
    const doc = (response?.message ?? response) as Record<string, unknown> | null
    if (doc && typeof doc === "object" && !Array.isArray(doc)) {
      const code = String(doc.name ?? doc.item_code ?? "").trim()
      if (code && code.toLowerCase() === itemCode.toLowerCase()) {
        return detailFromItemDoc(doc, itemCode)
      }
    }
  } catch {
    /* try search */
  }

  // 2) search_items by item code (catalogue may still list the SKU)
  try {
    const settings = await fetchOrderitSettings()
    const body = mergeOrderitIntoBody(
      {
        search_key: itemCode,
        customer: user.customerId,
        warehouse,
        company: user.companyName,
        include_item_details: true,
        page: 1,
        page_size: 20,
      },
      settings,
      { inStockOnlyOverride: false }
    )
    const response = await apiClient.request<any>(
      "/api/method/prosessed_orderit.orderit.search_items?inStockOnly=0",
      { method: "POST", body: JSON.stringify(body) }
    )
    const payload = response?.message || response
    const items: unknown[] = Array.isArray(payload?.items)
      ? payload.items
      : Array.isArray(payload)
        ? payload
        : []
    const match = items.find((row) => {
      if (!row || typeof row !== "object") return false
      const code = String(
        (row as Record<string, unknown>).item_code ??
          (row as Record<string, unknown>).name ??
          ""
      )
        .trim()
        .toLowerCase()
      return code === itemCode.toLowerCase()
    }) as Record<string, unknown> | undefined
    if (match) return detailFromItemDoc(match, itemCode)
  } catch {
    /* give up */
  }

  return null
}

export function useItemDetails(itemCode: string | null, qty: number = 1) {
  const { user } = useAuth()
  const { data: warehousesData } = useWarehousesByCustomerBranch()
  const resolvedWarehouse = warehousesData?.default_warehouse || user?.defaultWarehouse || ""

  const normalizedCode = (() => {
    if (!itemCode) return null
    try {
      return decodeURIComponent(String(itemCode)).trim() || null
    } catch {
      return String(itemCode).trim() || null
    }
  })()

  // Don't include qty in key to avoid refetching on quantity change - price calculation happens client-side
  const key =
    user && normalizedCode
      ? ["itemDetails", "v2", normalizedCode, user.customerId, resolvedWarehouse]
      : null

  return useSWR(
    key,
    async () => {
      if (!user || !normalizedCode) return null

      const requestBodies = [
        {
          item_code: normalizedCode,
          customer: user.customerId,
          qty,
          warehouse: resolvedWarehouse,
          company: user.companyName,
        },
        // Some OrderIT builds 417 when warehouse/company is wrong for one SKU
        {
          item_code: normalizedCode,
          customer: user.customerId,
          qty,
        },
      ]

      let lastError: unknown = null
      for (const body of requestBodies) {
        for (let attempt = 0; attempt < 3; attempt++) {
          if (attempt > 0) {
            await new Promise((r) => setTimeout(r, 280 * attempt))
          }
          try {
            const response = await apiClient.request<any>(
              "/api/method/prosessed_orderit.orderit.get_item_details",
              { method: "POST", body: JSON.stringify(body) }
            )
            const detail = response?.message ?? response
            if (isUsableItemDetail(detail)) {
              if (process.env.NODE_ENV === "development") {
                console.log(
                  `[Item Details API] OK for ${normalizedCode}`,
                  { item_code: detail.item_code, item_name: detail.item_name }
                )
              }
              return detail
            }
          } catch (err) {
            lastError = err
            const status = err instanceof ApiError ? err.status : 0
            if (status !== 417 && status !== 429 && status !== 502 && status !== 503) {
              break
            }
          }
        }
      }

      const fallback = await fetchItemDetailsFallback(
        normalizedCode,
        user,
        resolvedWarehouse
      )
      if (fallback) {
        if (process.env.NODE_ENV === "development") {
          console.warn(
            `[Item Details API] get_item_details failed for ${normalizedCode}; using Item/search fallback`,
            lastError
          )
        }
        return fallback
      }

      if (lastError) throw lastError
      return null
    },
    {
      revalidateOnFocus: false,
      keepPreviousData: false, // Don't keep previous data when itemCode changes
      shouldRetryOnError: false,
    },
  )
}

/**
 * All selling Pricing Rules for an item (Offers rail).
 * `get_item_details` usually returns only the winning rule for the current qty;
 * Promotional Schemes generate multiple Pricing Rules that we list here for display.
 */
export function useItemPricingRules(itemCode: string | null) {
  const { user } = useAuth()
  const { data: warehousesData } = useWarehousesByCustomerBranch()
  const resolvedWarehouse = warehousesData?.default_warehouse || user?.defaultWarehouse || ""
  const key =
    user && itemCode
      ? (["itemPricingRules", itemCode, user.customerId, user.companyName, resolvedWarehouse] as const)
      : null

  return useSWR(
    key,
    async () => {
      if (!user || !itemCode) return [] as Record<string, unknown>[]

      const hydrateRules = async (rows: Record<string, unknown>[]) => {
        const names = rows
          .map((row) => String(row.name || "").trim())
          .filter(Boolean)
        if (names.length === 0) return rows

        const hydrated = await Promise.all(
          names.map(async (name) => {
            try {
              const response = await apiClient.request<any>("/api/method/frappe.client.get", {
                method: "POST",
                body: JSON.stringify({ doctype: "Pricing Rule", name }),
              })
              const doc = response?.message ?? response
              return doc && typeof doc === "object" ? (doc as Record<string, unknown>) : null
            } catch {
              return null
            }
          })
        )

        return rows.map((row, index) => {
          const full = hydrated[index]
          return full ? { ...row, ...full } : row
        })
      }

      const collectFromDetails = async () => {
        // Probe several qtys so min_qty slabs (2 / 5 / 10) surface their rules.
        const qtys = [1, 2, 5, 10]
        const batches = await Promise.all(
          qtys.map(async (qty) => {
            try {
              const response = await apiClient.request<any>(
                "/api/method/prosessed_orderit.orderit.get_item_details",
                {
                  method: "POST",
                  body: JSON.stringify({
                    item_code: itemCode,
                    customer: user.customerId,
                    qty,
                    warehouse: resolvedWarehouse,
                    company: user.companyName,
                  }),
                }
              )
              return response?.message || response
            } catch {
              return null
            }
          })
        )
        const byId = new Map<string, Record<string, unknown>>()
        const nameOnly = new Set<string>()
        for (const detail of batches) {
          if (!detail || typeof detail !== "object") continue
          const candidates = [
            (detail as { pricing_rule_details?: unknown }).pricing_rule_details,
            (detail as { pricing_rules?: unknown }).pricing_rules,
          ]
          for (const candidate of candidates) {
            if (typeof candidate === "string") {
              candidate
                .split(",")
                .map((part) => part.trim())
                .filter(Boolean)
                .forEach((name) => nameOnly.add(name))
              continue
            }
            if (!Array.isArray(candidate)) continue
            for (const row of candidate) {
              if (typeof row === "string") {
                const name = row.trim()
                if (name) nameOnly.add(name)
                continue
              }
              if (!row || typeof row !== "object") continue
              const record = row as Record<string, unknown>
              const id = String(record.name || record.title || "").trim()
              if (!id || byId.has(id)) continue
              byId.set(id, record)
            }
          }
        }

        for (const name of nameOnly) {
          if (byId.has(name)) continue
          byId.set(name, { name })
        }

        return hydrateRules([...byId.values()])
      }

      try {
        const response = await apiClient.request<any>("/api/method/frappe.client.get_list", {
          method: "POST",
          body: JSON.stringify({
            doctype: "Pricing Rule",
            fields: [
              "name",
              "title",
              "min_qty",
              "min_amt",
              "discount_percentage",
              "discount_amount",
              "price_or_product_discount",
              "rate_or_discount",
              "free_item",
              "free_qty",
              "same_item",
              "uom",
              "promotional_scheme",
              "currency",
              "company",
            ],
            filters: [
              ["disable", "=", 0],
              ["selling", "=", 1],
              ["Pricing Rule Item", "item_code", "=", itemCode],
            ],
            limit_page_length: 50,
          }),
        })
        const rows = response?.message ?? response
        if (Array.isArray(rows) && rows.length > 0) {
          const full = await hydrateRules(rows as Record<string, unknown>[])
          if (process.env.NODE_ENV === "development") {
            console.log(`[Item Pricing Rules] ${itemCode}: ${full.length} via get_list`)
          }
          return full
        }
      } catch (err) {
        // Portal roles may lack Pricing Rule read — fall back to qty probes.
        if (process.env.NODE_ENV === "development") {
          console.warn(`[Item Pricing Rules] get_list failed for ${itemCode}`, err)
        }
      }

      const probed = await collectFromDetails()
      if (process.env.NODE_ENV === "development") {
        console.log(`[Item Pricing Rules] ${itemCode}: ${probed.length} via qty probe`)
      }
      return probed
    },
    {
      revalidateOnFocus: false,
      dedupingInterval: 30_000,
    }
  )
}

/**
 * Resolve catalog images for line items that omit `image`.
 * - Pass only codes that already lack an image (callers should filter).
 * - One batched Item `get_list` (not N× get_item_details).
 * - Codes with no Item.image are omitted → UI keeps default placeholder.
 */
export function useItemImageMap(itemCodes: string[]) {
  const { user } = useAuth()
  const uniqueCodes = Array.from(
    new Set(itemCodes.map((code) => String(code || "").trim()).filter(Boolean))
  ).sort()
  const key =
    user && uniqueCodes.length > 0
      ? ["itemImageMap", uniqueCodes.join("|"), user.customerId]
      : null

  return useSWR(
    key,
    async () => {
      if (!user || uniqueCodes.length === 0) {
        return {} as Record<string, string | string[] | null>
      }

      try {
        const response = await apiClient.request<{ message?: unknown } | unknown>(
          "/api/method/frappe.client.get_list",
          {
            method: "POST",
            body: JSON.stringify({
              doctype: "Item",
              fields: ["name", "image"],
              filters: [["name", "in", uniqueCodes]],
              limit_page_length: uniqueCodes.length,
            }),
          }
        )
        const rows = (response as { message?: unknown })?.message ?? response
        const map: Record<string, string | string[] | null> = {}
        if (!Array.isArray(rows)) return map

        for (const row of rows as Array<Record<string, unknown>>) {
          const code = typeof row.name === "string" ? row.name.trim() : ""
          if (!code) continue
          const image = row.image
          // Only store real images — missing stays unset so placeholder is used
          if (typeof image === "string" && image.trim()) {
            map[code] = image.trim()
          } else if (Array.isArray(image) && image.length > 0) {
            map[code] = image
          }
        }
        return map
      } catch {
        // Failures leave placeholders; never block the page
        return {} as Record<string, string | string[] | null>
      }
    },
    {
      revalidateOnFocus: false,
      shouldRetryOnError: false,
    }
  )
}

export type TopSellingItemRow = {
  item_code: string
  item_name?: string
  total_qty?: number
  total_amount?: number
  image?: string
  [key: string]: unknown
}

const normalizeTopSellingRows = (raw: unknown): TopSellingItemRow[] => {
  const asRows = (value: unknown): unknown[] => {
    if (Array.isArray(value)) return value
    if (!value || typeof value !== "object") return []
    const o = value as Record<string, unknown>
    if (Array.isArray(o.items)) return o.items
    if (Array.isArray(o.data)) return o.data
    if (Array.isArray(o.top_selling_items)) return o.top_selling_items
    if (Array.isArray(o.message)) return o.message
    if (o.message && typeof o.message === "object") {
      return asRows(o.message)
    }
    return []
  }

  const out: TopSellingItemRow[] = []
  for (const row of asRows(raw)) {
    if (!row || typeof row !== "object") continue
    const r = row as Record<string, unknown>
    const itemCode = String(r.item_code ?? r.itemCode ?? "").trim()
    const docName = String(r.name ?? "").trim()
    const itemName = String(r.item_name ?? r.item_name_in_cart ?? "").trim()
    // Item.name is the item_code in this ERP (e.g. P-06105). Prefer item_code, else name.
    const code = itemCode || docName
    if (!code) continue
    const qty = Number(
      r.total_qty ??
        r.sold_qty ??
        r.qty_sold ??
        r.sold_last_month ??
        r.qty_sold_last_month ??
        r.last_month_sold ??
        r.purchase_count ??
        r.qty
    )
    out.push({
      ...r,
      item_code: code,
      item_name: itemName || (docName && docName !== code ? docName : "") || code,
      total_qty: Number.isFinite(qty) && qty > 0 ? qty : undefined,
      total_amount: Number(r.total_amount ?? r.amount) || undefined,
      image: typeof r.image === "string" ? r.image : undefined,
      sold_last_month: Number.isFinite(qty) && qty > 0 ? qty : undefined,
    })
  }
  return out
}

/**
 * Top selling items (6-month sales window).
 * Prefer `get_top_selling_items*`; if missing/empty use customer
 * `top_selling_items` (Account page) then `get_most_bought_items_vtwo`.
 */
export function useTopSellingItems(enabled: boolean = true) {
  const { user } = useAuth()
  const { data: warehousesData } = useWarehousesByCustomerBranch()
  const key = user && enabled ? ["topSellingItems", "v3", user.customerId] : null

  return useSWR(
    key,
    async (): Promise<TopSellingItemRow[]> => {
      if (!user) return []

      const warehouse =
        user.defaultWarehouse || warehousesData?.default_warehouse || ""

      const methods = [
        "prosessed_orderit.orderit.get_top_selling_items",
        "prosessed_orderit.orderit.get_top_selling_items_vtwo",
        "prosessed_orderit.orderit.get_top_selling_item",
      ]

      for (const method of methods) {
        const path = `/api/method/${method}`
        const params = new URLSearchParams({
          customer_id: user.customerId,
          time_frame: "6 months",
        })
        if (user.companyName) params.set("company", user.companyName)
        if (warehouse) params.set("warehouse", warehouse)

        try {
          const response = await apiClient.request<any>(`${path}?${params}`, {
            method: "GET",
          })
          const items = normalizeTopSellingRows(response?.message ?? response)
          if (items.length > 0) return items
        } catch {
          /* try POST */
        }

        try {
          const response = await apiClient.request<any>(path, {
            method: "POST",
            body: JSON.stringify({
              customer_id: user.customerId,
              customer: user.customerId,
              company: user.companyName,
              warehouse,
              time_frame: "6 months",
            }),
          })
          const items = normalizeTopSellingRows(response?.message ?? response)
          if (items.length > 0) return items
        } catch {
          /* try next method */
        }
      }

      // Same payload as Account → "Top selling items"
      try {
        const response = await apiClient.request<any>(
          `/api/method/prosessed_orderit.orderit.get_customer_details?customer_id=${encodeURIComponent(user.customerId)}`,
          { method: "GET" }
        )
        const details = response?.message ?? response
        const fromCustomer = normalizeTopSellingRows(
          (details as { top_selling_items?: unknown })?.top_selling_items
        )
        if (fromCustomer.length > 0) return fromCustomer
      } catch {
        /* try most-bought */
      }

      // Known working OrderIT top-sales feed (6 months). Skip portal
      // in-stock-only so an empty/late warehouse cannot wipe the list.
      try {
        const settings = await fetchOrderitSettings()
        const body = mergeOrderitIntoBody(
          {
            customer_id: user.customerId,
            time_frame: "6 months",
            min_purchase_count: 1,
            page: 1,
            page_size: 100,
            warehouse,
          },
          settings,
          { inStockOnlyOverride: false }
        )
        const response = await apiClient.request<any>(
          "/api/method/prosessed_orderit.orderit.get_most_bought_items_vtwo",
          {
            method: "POST",
            body: JSON.stringify(body),
          }
        )
        const msg = response?.message
        const raw = Array.isArray(msg?.items)
          ? msg.items
          : Array.isArray(msg?.data)
            ? msg.data
            : Array.isArray(response?.items)
              ? response.items
              : Array.isArray(msg)
                ? msg
                : response
        return normalizeTopSellingRows(raw)
      } catch {
        return []
      }
    },
    {
      revalidateOnFocus: false,
      dedupingInterval: 60_000,
    }
  )
}

export type PromoSchemeItemMeta = {
  item_code: string
  buy: number
  free: number
  offered: boolean
  free_item?: string
  item_name?: string
  image?: string
  item_group?: string
  brand?: string
  stock_uom?: string
}

const isProductSchemeRule = (r: Record<string, unknown>): boolean => {
  const freeQty = Number(r.free_qty)
  const same = r.same_item === 1 || r.same_item === true || r.same_item === "1"
  const kind = String(r.price_or_product_discount || "")
  const hasFreeItem = Boolean(String(r.free_item || "").trim())
  return (
    same ||
    (Number.isFinite(freeQty) && freeQty > 0) ||
    hasFreeItem ||
    /product/i.test(kind) ||
    Boolean(String(r.promotional_scheme || "").trim())
  )
}

const absorbSchemeItem = (
  byCode: Map<string, PromoSchemeItemMeta>,
  code: string,
  rule: Record<string, unknown>
) => {
  const itemCode = code.trim()
  if (!itemCode) return
  const buy = Math.max(1, Number(rule.min_qty) || 1)
  const free = Math.max(0, Number(rule.free_qty) || 0)
  const freeItem = String(rule.free_item || "").trim()
  const same = rule.same_item === 1 || rule.same_item === true || rule.same_item === "1"
  const offered = Boolean(freeItem) && !same
  const prev = byCode.get(itemCode)
  if (prev) {
    byCode.set(itemCode, {
      ...prev,
      buy: buy < prev.buy ? buy : prev.buy,
      free: free > 0 ? free : prev.free,
      offered: prev.offered || offered,
      free_item: prev.free_item || freeItem || undefined,
    })
    return
  }
  byCode.set(itemCode, {
    item_code: itemCode,
    buy,
    free: free > 0 ? free : same ? 1 : 0,
    offered,
    free_item: freeItem || undefined,
  })
}

/**
 * Resolve scheme meta for specific item codes (same Pricing Rule lookup as item detail).
 * Used to catch items like P-00057 when the bulk Pricing Rule list misses them.
 */
export function useSchemeMetaForItemCodes(
  itemCodes: string[],
  enabled: boolean
) {
  const { user } = useAuth()
  const unique = Array.from(
    new Set(itemCodes.map((c) => String(c || "").trim()).filter(Boolean))
  )
    .sort()
    .slice(0, 40)
  const key =
    user && enabled && unique.length > 0
      ? ["schemeMetaForCodes", user.customerId, unique.join("|")]
      : null

  return useSWR(
    key,
    async (): Promise<PromoSchemeItemMeta[]> => {
      if (!user || unique.length === 0) return []

      const out: PromoSchemeItemMeta[] = []
      const CHUNK = 6
      for (let i = 0; i < unique.length; i += CHUNK) {
        const slice = unique.slice(i, i + CHUNK)
        const batch = await Promise.all(
          slice.map(async (itemCode) => {
            try {
              const response = await apiClient.request<any>(
                "/api/method/frappe.client.get_list",
                {
                  method: "POST",
                  body: JSON.stringify({
                    doctype: "Pricing Rule",
                    fields: [
                      "name",
                      "title",
                      "min_qty",
                      "free_qty",
                      "same_item",
                      "free_item",
                      "price_or_product_discount",
                      "promotional_scheme",
                    ],
                    filters: [
                      ["disable", "=", 0],
                      ["selling", "=", 1],
                      ["Pricing Rule Item", "item_code", "=", itemCode],
                    ],
                    limit_page_length: 10,
                  }),
                }
              )
              const rows = response?.message ?? response
              if (!Array.isArray(rows) || rows.length === 0) return null
              const rule = (rows as Record<string, unknown>[]).find(isProductSchemeRule)
              if (!rule) return null
              const buy = Math.max(1, Number(rule.min_qty) || 1)
              const free = Math.max(0, Number(rule.free_qty) || 0)
              const freeItem = String(rule.free_item || "").trim()
              const same =
                rule.same_item === 1 ||
                rule.same_item === true ||
                rule.same_item === "1"
              return {
                item_code: itemCode,
                buy,
                free: free > 0 ? free : same ? 1 : 0,
                offered: Boolean(freeItem) && !same,
                free_item: freeItem || undefined,
              } satisfies PromoSchemeItemMeta
            } catch {
              return null
            }
          })
        )
        for (const row of batch) {
          if (row) out.push(row)
        }
      }
      return out
    },
    {
      revalidateOnFocus: false,
      dedupingInterval: 60_000,
    }
  )
}

/**
 * Item codes with active product schemes / free-item offers from Pricing Rule.
 * Loaded only when Schemes & offers filters are on.
 * Hydrates rule docs (same path as item detail) so portal roles without
 * Pricing Rule Item list permission still resolve item codes.
 */
export function usePromotionalSchemeItems(enabled: boolean) {
  const { user } = useAuth()
  const key = user && enabled ? ["promoSchemeItems", "v2", user.customerId, user.companyName] : null

  return useSWR(
    key,
    async (): Promise<PromoSchemeItemMeta[]> => {
      if (!user) return []

      let rules: Record<string, unknown>[] = []
      try {
        const response = await apiClient.request<any>("/api/method/frappe.client.get_list", {
          method: "POST",
          body: JSON.stringify({
            doctype: "Pricing Rule",
            fields: [
              "name",
              "title",
              "min_qty",
              "free_qty",
              "same_item",
              "free_item",
              "price_or_product_discount",
              "promotional_scheme",
              "company",
              "apply_on",
            ],
            filters: [
              ["disable", "=", 0],
              ["selling", "=", 1],
            ],
            limit_page_length: 100,
          }),
        })
        const rows = response?.message ?? response
        if (Array.isArray(rows)) {
          rules = (rows as Record<string, unknown>[]).filter(isProductSchemeRule)
        }
      } catch {
        return []
      }

      if (rules.length === 0) return []

      const byCode = new Map<string, PromoSchemeItemMeta>()
      const names = rules
        .map((r) => String(r.name || "").trim())
        .filter(Boolean)
        .slice(0, 60)

      // Hydrate full Pricing Rule docs (includes `items` child) — works for portal roles
      const CHUNK = 8
      for (let i = 0; i < names.length; i += CHUNK) {
        const slice = names.slice(i, i + CHUNK)
        const docs = await Promise.all(
          slice.map(async (name) => {
            try {
              const response = await apiClient.request<any>("/api/method/frappe.client.get", {
                method: "POST",
                body: JSON.stringify({ doctype: "Pricing Rule", name }),
              })
              const doc = response?.message ?? response
              return doc && typeof doc === "object" ? (doc as Record<string, unknown>) : null
            } catch {
              return null
            }
          })
        )
        for (let j = 0; j < slice.length; j++) {
          const doc = docs[j]
          const fallback = rules.find((r) => String(r.name || "") === slice[j]) || {}
          const rule = doc ? { ...fallback, ...doc } : fallback
          if (!isProductSchemeRule(rule)) continue

          const childItems = Array.isArray(rule.items) ? rule.items : []
          if (childItems.length > 0) {
            for (const child of childItems) {
              if (!child || typeof child !== "object") continue
              const c = child as Record<string, unknown>
              absorbSchemeItem(byCode, String(c.item_code ?? c.item ?? ""), rule)
            }
            continue
          }

          // Some rules store a single item_code on the parent
          const direct = String(rule.item_code || "").trim()
          if (direct) absorbSchemeItem(byCode, direct, rule)
        }
      }

      // Fast path if get failed: Pricing Rule Item list (when permitted)
      if (byCode.size === 0) {
        try {
          const response = await apiClient.request<any>("/api/method/frappe.client.get_list", {
            method: "POST",
            body: JSON.stringify({
              doctype: "Pricing Rule Item",
              fields: ["parent", "item_code"],
              filters: [["parent", "in", names]],
              limit_page_length: 500,
            }),
          })
          const rows = response?.message ?? response
          if (Array.isArray(rows)) {
            const ruleByName = new Map(rules.map((r) => [String(r.name || ""), r]))
            for (const row of rows as Array<{ parent?: string; item_code?: string }>) {
              const parent = String(row.parent || "").trim()
              const rule = ruleByName.get(parent)
              if (!rule) continue
              absorbSchemeItem(byCode, String(row.item_code || ""), rule)
            }
          }
        } catch {
          /* ignore */
        }
      }

      const codes = [...byCode.keys()]
      if (codes.length === 0) return []

      try {
        const response = await apiClient.request<any>("/api/method/frappe.client.get_list", {
          method: "POST",
          body: JSON.stringify({
            doctype: "Item",
            fields: ["name", "item_name", "image", "item_group", "brand", "stock_uom"],
            filters: [["name", "in", codes]],
            limit_page_length: codes.length,
          }),
        })
        const rows = response?.message ?? response
        if (Array.isArray(rows)) {
          for (const row of rows as Record<string, unknown>[]) {
            const code = String(row.name || "").trim()
            const meta = byCode.get(code)
            if (!meta) continue
            byCode.set(code, {
              ...meta,
              item_name: String(row.item_name || meta.item_name || code),
              image: typeof row.image === "string" ? row.image : meta.image,
              item_group: String(row.item_group || meta.item_group || ""),
              brand: String(row.brand || meta.brand || ""),
              stock_uom: String(row.stock_uom || meta.stock_uom || "Unit"),
            })
          }
        }
      } catch {
        /* display fields optional */
      }

      return [...byCode.values()]
    },
    {
      revalidateOnFocus: false,
      dedupingInterval: 60_000,
    }
  )
}

export function useMostBoughtItems(params?: UseMostBoughtItemsParams) {
  const { user } = useAuth()
  const { data: warehousesData } = useWarehousesByCustomerBranch()
  const resolvedWarehouse =
    user?.defaultWarehouse || warehousesData?.default_warehouse || ""

  // Warehouse omitted from key so this does not wait on / re-fire after branch API
  const key = user && params ? ["mostBought", params, user.customerId] : null

  return useSWR(
    key,
    async () => {
      if (!user || !params) return null

      let filterByBrand: string | string[] | undefined = params.filterByBrand
      if (Array.isArray(filterByBrand) && filterByBrand.length === 0) {
        filterByBrand = undefined
      }

      const url = "/api/method/prosessed_orderit.orderit.get_most_bought_items_vtwo"

      const settings = await fetchOrderitSettings()
      const warehouse =
        params.warehouse ||
        user.defaultWarehouse ||
        warehousesData?.default_warehouse ||
        resolvedWarehouse ||
        ""

      const baseBody: Record<string, unknown> = {
        customer_id: user.customerId,
        time_frame: params.time_frame || "6 months",
        min_purchase_count: params.min_purchase_count || 1,
        page: params.page || 1,
        page_size: params.page_size || 20,
        filterByBrand: filterByBrand,
        warehouse,
      }
      if (params.sortByQty === "asc" || params.sortByQty === "desc") {
        baseBody.sortByQty = params.sortByQty
      }
      if (params.inStockOnly === true) baseBody.inStockOnly = 1
      if (params.inStockOnly === false) baseBody.inStockOnly = 0

      const body = mergeOrderitIntoBody(baseBody, settings, {
        sortByQty:
          params.sortByQty === "asc" || params.sortByQty === "desc" ? params.sortByQty : undefined,
        // Do not apply in-stock filter from portal settings on initial load; only when user explicitly sets it
        inStockOnlyOverride:
          params.inStockOnly === true ? true : params.inStockOnly === false ? false : undefined,
      })

      const extraParams = new URLSearchParams()
      if (params.inStockOnly === true) {
        extraParams.set("inStockOnly", "1")
        extraParams.set("warehouse", String(warehouse || ""))
        if (!(params.sortByQty === "asc" || params.sortByQty === "desc")) {
          extraParams.set("sortByRecommended", "1")
        }
      }
      const endpointWithParams = extraParams.toString() ? `${url}?${extraParams}` : url

      const response = await apiClient.request<any>(endpointWithParams, {
        method: "POST",
        body: JSON.stringify(body),
      })
      const items = response?.message?.items || response?.items || []
      console.log(`[MostBought API] POST ${url} - Status: ${response?.status || response?.message?.status || 'OK'} - Items: ${items.length}`)
      return response
    },
    {
      revalidateOnFocus: false,
      keepPreviousData: true,
    },
  )
}

/** Formats YYYY-MM-DD to DD-MM-YYYY for API. */
function toApiDate(isoDate: string): string {
  if (!isoDate || isoDate.length < 10) return ""
  const [y, m, d] = isoDate.slice(0, 10).split("-")
  return [d, m, y].join("-")
}

export interface UseQuotationsParams {
  startDate?: string
  endDate?: string
}

export function useQuotations(params?: UseQuotationsParams) {
  const { user } = useAuth()
  const startDate = params?.startDate ?? ""
  const endDate = params?.endDate ?? ""

  // Do not filter by owner=email — that hid quotes created by other users for the same customer.
  // get_all_quotations ignores customer_name server-side, so we resolve the display name and
  // scope the list client-side to prevent cross-customer leakage.
  const key =
    user && user.customerId ? ["quotations", user.customerId, startDate, endDate] : null

  return useSWR(
    key,
    async () => {
      if (!user?.customerId) return null

      const customerNameResponse = await apiClient.request<{ message?: unknown }>(
        `/api/method/prosessed_orderit.orderit.get_customer_names?customer_id=${encodeURIComponent(
          user.customerId
        )}`,
        { method: "GET" }
      )
      const customerDisplayName = resolveCustomerDisplayName(
        customerNameResponse?.message,
        user.customerId
      )

      const search = new URLSearchParams()
      // Best-effort server hint (may be ignored); prefer display name when available.
      search.set("customer_name", customerDisplayName || user.customerId)
      if (startDate) search.set("startDate", toApiDate(startDate))
      if (endDate) search.set("endDate", toApiDate(endDate))

      const response = await apiClient.request<any>(
        `/api/method/prosessed_orderit.orderit.get_all_quotations?${search}`,
        {
          method: "GET",
        }
      )

      const msg = response?.message
      let list: any[] = []
      if (Array.isArray(msg)) list = msg
      else if (msg && typeof msg === "object" && Array.isArray((msg as any).quotations)) {
        list = (msg as any).quotations
      }

      const scopeName = (customerDisplayName || user.fullName || "").trim()
      // Fail closed: never show unscoped quotations if we cannot identify the customer.
      if (!scopeName) return []
      const needle = scopeName.toLowerCase()
      return list.filter(
        (q) => String(q?.customer_name || "").trim().toLowerCase() === needle
      )
    },
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: true,
    }
  )
}

export function useQuotationDetails(quotationId: string | null) {
  const { user } = useAuth()

  const key = user && quotationId ? ["quotationDetails", quotationId] : null

  return useSWR(
    key,
    async () => {
      if (!user || !quotationId) return null

      const response = await apiClient.request<any>(
        `/api/method/prosessed_orderit.orderit.get_quotation_details?quotation_id=${encodeURIComponent(
          quotationId
        )}`,
        {
          method: "GET",
        }
      )

      return response?.message || null
    },
    {
      revalidateOnFocus: false,
    }
  )
}

export interface UseSalesPersonOrdersParams {
  enabled?: boolean
  page?: number
  pageSize?: number
  salesPerson?: string
  startDate?: string
  endDate?: string
}

export function useSalesPersonOrders(params?: UseSalesPersonOrdersParams) {
  const { user } = useAuth()
  const page = params?.page ?? 1
  const pageSize = params?.pageSize ?? 20
  // Customer portal: list by customer only. Passing sales_person can hide
  // orders the customer just placed if the SO has no / different sales person.
  const salesPerson = user?.isCustomer
    ? ""
    : (params?.salesPerson ?? user?.salesPerson ?? "")
  const startDate = params?.startDate ?? ""
  const endDate = params?.endDate ?? ""

  const key = user && params?.enabled !== false
    ? ["salesPersonOrders", user.customerId, salesPerson, page, pageSize, startDate, endDate]
    : null

  return useSWR(
    key,
    async () => {
      if (!user) {
        return { total_sales_order_count: 0, sales_orders: [] }
      }

      const search = new URLSearchParams({
        page: String(page),
        page_size: String(pageSize),
      })
      // get_sales_person_orders matches Customer.name (id), not customer_name display.
      if (user.customerId) {
        search.set("customer_name", user.customerId)
      }
      if (salesPerson) {
        search.set("sales_person", salesPerson)
      }
      if (startDate) search.set("startDate", toApiDate(startDate))
      if (endDate) search.set("endDate", toApiDate(endDate))
      const response = await apiClient.request<any>(
        `/api/method/prosessed_orderit.orderit.get_sales_person_orders?${search}`,
        {
          method: "GET",
        }
      )
      const msg = response?.message
      if (!msg || typeof msg !== "object") return { total_sales_order_count: 0, sales_orders: [] }
      const orders = Array.isArray(msg.sales_orders) ? msg.sales_orders : []
      return {
        total_sales_order_count: msg.total_sales_order_count ?? orders.length,
        sales_orders: orders,
      }
    },
    {
      revalidateOnFocus: true,
      revalidateOnReconnect: true,
      dedupingInterval: 2000,
    }
  )
}

export async function fetchOrderDetailsOnce(orderId: string): Promise<unknown | null> {
  const response = await apiClient.request<any>(
    `/api/method/prosessed_orderit.orderit.get_order_details?order_id=${encodeURIComponent(orderId)}`,
    {
      method: "GET",
    }
  )
  return response?.message ?? null
}

export function useOrderDetails(orderId: string | null) {
  const { user } = useAuth()

  const key = user && orderId ? ["orderDetails", orderId] : null

  return useSWR(
    key,
    async () => {
      if (!user || !orderId) return null
      return fetchOrderDetailsOnce(orderId)
    },
    { revalidateOnFocus: false }
  )
}

export function useCustomerDetails(customerId: string | null) {
  const { user } = useAuth()

  const key = user && customerId ? ["customerDetails", customerId] : null

  return useSWR(
    key,
    async () => {
      if (!user || !customerId) return null
      const response = await apiClient.request<any>(
        `/api/method/prosessed_orderit.orderit.get_customer_details?customer_id=${encodeURIComponent(customerId)}`,
        {
          method: "GET",
        }
      )
      return response?.message ?? null
    },
    { revalidateOnFocus: false }
  )
}

type CustomerNameListRow = { name?: string; customer_name?: string }

const resolveCustomerDisplayName = (
  message: unknown,
  customerId: string
): string | null => {
  if (message == null) return null
  if (typeof message === "string") return message

  if (typeof message !== "object") return null
  const msg = message as Record<string, unknown>

  // Single-object shape: { customer_name: '...' }
  if (typeof msg.customer_name === "string" && msg.customer_name) {
    return msg.customer_name
  }

  // List API shape: { data: [{ name, customer_name }, ...] } (matches get_customer_names)
  const rawData = msg.data
  if (Array.isArray(rawData)) {
    const row = rawData.find(
      (item): item is CustomerNameListRow =>
        item != null &&
        typeof item === "object" &&
        "name" in item &&
        (item as CustomerNameListRow).name === customerId
    )
    if (row?.customer_name) return row.customer_name
  }

  return null
}

export function useCustomerName(customerId: string | null) {
  const { user } = useAuth()

  const key = user && customerId ? ["customerName", customerId] : null

  return useSWR(
    key,
    async () => {
      if (!user || !customerId) return null

      const response = await apiClient.request<{ message?: unknown }>(
        `/api/method/prosessed_orderit.orderit.get_customer_names?customer_id=${encodeURIComponent(
          customerId
        )}`,
        {
          method: "GET",
        }
      )

      return resolveCustomerDisplayName(response?.message, customerId)
    },
    { revalidateOnFocus: false }
  )
}

export interface UseTaggedItemsOptions {
  sortByQty?: "asc" | "desc"
  inStockOnly?: boolean | null
  page?: number
  page_size?: number
  /** Filter to a specific tag when the backend supports it */
  tag?: string
  /** When false, skip the request (SWR key is null). Default true. */
  enabled?: boolean
}

export function useTaggedItems(warehouse?: string, options?: UseTaggedItemsOptions) {
  const { user } = useAuth()
  const { data: warehousesData } = useWarehousesByCustomerBranch()
  const resolvedWarehouse =
    user?.defaultWarehouse || warehousesData?.default_warehouse || ""
  const page = options?.page || 1
  const pageSize = options?.page_size || 20
  const enabled = options?.enabled !== false

  const key =
    user && enabled
      ? [
          "taggedItems",
          user.customerId,
          user.companyName,
          page,
          pageSize,
          options?.tag || "",
          options?.sortByQty,
          options?.inStockOnly,
        ]
      : null

  return useSWR(
    key,
    async () => {
      if (!user) return null
      const settings = await fetchOrderitSettings()
      const wh =
        warehouse ||
        user.defaultWarehouse ||
        warehousesData?.default_warehouse ||
        resolvedWarehouse ||
        ""

      const params = new URLSearchParams({
        customer: user.customerId,
        qty: "1.0",
        company: user.companyName || "",
        sortQtyField: "actual",
        warehouse: wh,
        page: String(page),
        page_size: String(pageSize),
      })
      if (options?.tag) {
        // Backend variants differ across OrderIT builds
        params.set("tag", options.tag)
        params.set("tags", options.tag)
        params.set("filterByTag", options.tag)
      }
      appendOrderitToSearchParams(params, settings, {
        sortByQty:
          options?.sortByQty === "asc" || options?.sortByQty === "desc"
            ? options.sortByQty
            : undefined,
        // Do not apply in-stock filter from portal settings on initial load; only when user explicitly sets it
        inStockOnlyOverride:
          options?.inStockOnly === true ? true : options?.inStockOnly === false ? false : undefined,
      })

      const response = await apiClient.request<any>(
        `/api/method/prosessed_orderit.orderit_app.apis.quickaccess.tagged_items.tagged_items.get_items_with_tags_v2?${params}`,
        {
          method: "GET",
        }
      )

      const raw = response?.message
      const items = Array.isArray(raw)
        ? raw
        : Array.isArray(raw?.items)
          ? raw.items
          : []
      const apiPagination = raw && !Array.isArray(raw) ? raw.pagination : undefined
      const totalRecords =
        typeof apiPagination?.total_records === "number"
          ? apiPagination.total_records
          : typeof raw?.total_records === "number"
            ? raw.total_records
            : typeof raw?.total_items_with_tags === "number"
              ? raw.total_items_with_tags
              : undefined
      const pagination =
        apiPagination && typeof apiPagination === "object"
          ? {
              ...apiPagination,
              // Always stamp the requested page so keepPreviousData can't
              // commit the previous page's rows under the next page key.
              current_page:
                typeof apiPagination.current_page === "number"
                  ? apiPagination.current_page
                  : page,
            }
          : typeof totalRecords === "number"
            ? {
                total_records: totalRecords,
                current_page: page,
                page_size: pageSize,
                has_next_page: page * pageSize < totalRecords,
              }
            : {
                total_records: items.length,
                current_page: page,
                page_size: pageSize,
                has_next_page: items.length >= pageSize,
              }

      return {
        items,
        pagination,
        brands: raw && !Array.isArray(raw) ? raw.brands : undefined,
        total_items_with_tags:
          raw && !Array.isArray(raw) ? raw.total_items_with_tags : undefined,
      }
    },
    { revalidateOnFocus: false, keepPreviousData: true }
  )
}

export interface Banner {
  title: string
  subtitle?: string
  image_url: string
  redirect_url?: string | null
}

export interface Deal {
  title: string
  tag: string
  image_url: string
  redirect_url?: string | null
}

export interface AnnouncementPopupConfig {
  enabled?: boolean
  image_url?: string | null
  redirect_url?: string | null
  start_date?: string | null
  end_date?: string | null
}

export interface SocialHandlesConfig {
  instagram_url?: string | null
  facebook_url?: string | null
  twitter_url?: string | null
  linkedin_url?: string | null
  youtube_url?: string | null
}
export interface CompanyPagesConfig {
  about_us_url?: string | null
  our_story_url?: string | null
  contact_us_phone?: string | null
  contact_us_email?: string | null
  terms_of_use_url?: string | null
  privacy_policy_url?: string | null
  b2b_sub_heading?: string | null
  sub_heading?: string | null
}
export interface BannersAndDealsResponse {
  company_logo?: string
  banners: Banner[]
  deals: Deal[]
  announcement_popup?: AnnouncementPopupConfig | null
  social_handles?: SocialHandlesConfig | null
  company_pages?: CompanyPagesConfig | null
  /** Home headline from B2B Portal Settings `b2b_sub_heading`. Empty when unset. */
  home_heading?: string | null
  b2b_sub_heading?: string | null
  description_heading?: string | null
  description?: string | null
  price_list_url?: string | null
  free_delivery_threshold?: number | null
  /**
   * Controls whether the backend should create a Sales Order vs a Quotation
   * when submitting the cart.
   */
  order_quote_logic?: {
    create_order?: number | null
    create_quote?: number | null
  } | null
}

const fetchBannersAndDeals = async (anonymous = false): Promise<BannersAndDealsResponse> => {
  const response = await apiClient.request<any>(
    "/api/method/prosessed_order.api.get_b2b_banners_and_deals",
    {
      method: "POST",
      body: JSON.stringify({}),
      anonymous,
    },
  )

  const raw = response?.message || response
  const data = raw && typeof raw === "object" ? raw : {}
  const pages =
    data.company_pages && typeof data.company_pages === "object" ? data.company_pages : null

  return {
    company_logo: typeof data.company_logo === "string" ? data.company_logo : undefined,
    banners: Array.isArray(data.banners)
      ? data.banners
          .map((banner: Record<string, unknown>) => {
            const image =
              firstPortalText(banner?.image_url, banner?.image, banner?.banner_image, banner?.banner) || ""
            return {
              title: typeof banner?.title === "string" ? banner.title : "",
              subtitle: typeof banner?.subtitle === "string" ? banner.subtitle : undefined,
              image_url: image,
              redirect_url:
                typeof banner?.redirect_url === "string"
                  ? banner.redirect_url
                  : typeof banner?.redirect === "string"
                    ? banner.redirect
                    : null,
            }
          })
          .filter((banner: Banner) => banner.image_url)
      : [],
    deals: Array.isArray(data.deals) ? data.deals : [],
    announcement_popup: data.announcement_popup ?? null,
    social_handles: data.social_handles ?? null,
    company_pages: pages,
    order_quote_logic: data.order_quote_logic ?? { create_order: 0, create_quote: 1 },
    b2b_sub_heading: firstPortalText(data.b2b_sub_heading, pages?.b2b_sub_heading),
    home_heading: firstPortalText(data.b2b_sub_heading, pages?.b2b_sub_heading),
    description_heading: firstPortalText(
      data.description_heading,
      pages && typeof pages === "object"
        ? (pages as { description_heading?: unknown }).description_heading
        : null
    ),
    description: firstPortalText(
      data.description,
      pages && typeof pages === "object" ? (pages as { description?: unknown }).description : null
    ),
    price_list_url: firstPortalText(
      data.price_list_url,
      data.price_list,
      pages && typeof pages === "object" ? (pages as { price_list_url?: unknown }).price_list_url : null
    ),
    free_delivery_threshold: firstPortalNumber(
      data.free_delivery_threshold,
      data.free_delivery_over,
      data.minimum_order_for_free_delivery
    ),
  }
}

const firstPortalText = (...values: unknown[]): string | null => {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim()
  }
  return null
}

const firstPortalNumber = (...values: unknown[]): number | null => {
  for (const value of values) {
    const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN
    if (Number.isFinite(parsed) && parsed > 0) return parsed
  }
  return null
}

export function useBannersAndDeals() {
  const { user, isLoading: authLoading } = useAuth()

  // Home requires auth; never fetch as guest. A guest/anonymous call returns empty
  // banners, and swallowing that as success made the UI stick on defaults until a
  // full refresh (soft login kept the empty SWR entry / errored first paint).
  const swrKey =
    authLoading || !user
      ? null
      : (["bannersAndDeals", user.email, user.companyUrl] as const)

  const swr = useSWR(
    swrKey,
    () => fetchBannersAndDeals(),
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: true,
      revalidateOnMount: true,
      dedupingInterval: 60000, // Cache for 1 minute
      shouldRetryOnError: true,
      errorRetryCount: 3,
    }
  )

  // Keep the skeleton up while auth is resolving or the first authenticated
  // fetch has not produced data yet (including retries after a transient error).
  const waitingForData = Boolean(swrKey) && !swr.data && !swr.error
  return {
    ...swr,
    isLoading: authLoading || swr.isLoading || (swr.isValidating && waitingForData),
  }
}

export function useCompanyPages() {
  const { user, isLoading: authLoading } = useAuth()
  const banners = useBannersAndDeals()
  const guestCompanyUrl = !authLoading && !user ? readGuestCompanyUrl() : ""

  const guest = useSWR(
    guestCompanyUrl ? (["companyPages", guestCompanyUrl] as const) : null,
    async () => {
      setApiBaseUrl(guestCompanyUrl)
      const data = await fetchBannersAndDeals(true)
      return data.company_pages ?? null
    },
    {
      revalidateOnFocus: false,
      revalidateOnMount: true,
      dedupingInterval: 60000,
    },
  )

  if (user) {
    return {
      companyPages: banners.data?.company_pages ?? null,
      isLoading: banners.isLoading,
    }
  }

  return {
    companyPages: guest.data ?? null,
    isLoading: authLoading || Boolean(guestCompanyUrl && !guest.data && !guest.error),
  }
}

/** `customerName` must be ERPNext `Customer.customer_name` (see `useCustomerName`), not document `name`. */
export function useCustomerStatement(
  customerName: string | null,
  startDate: string | null,
  endDate: string | null
) {
  const key =
    customerName && startDate && endDate
      ? ["statement", customerName, startDate, endDate]
      : null

  return useSWR(
    key,
    async () => {
      if (!customerName || !startDate || !endDate) return null

      try {
        return await apiClient.getCustomerStatementUrl(customerName, startDate, endDate)
      } catch (error) {
        console.error("Error fetching statement URL:", error)
        throw error
      }
    },
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: true,
    }
  )
}

export interface PaginationInfo {
  total_records?: number
  has_next_page?: boolean
}

export interface UseAllInvoicesParams {
  page?: number
  pageSize?: number
  customerId?: string | null
}

export interface ReturnRequestItem {
  item_code?: string
  item_name?: string
  item_group?: string
  qty?: number
  quantity?: number
  rate?: number
  amount?: number
  uom?: string
}

export interface ReturnRequestCreditNote {
  invoice_id?: string
  posting_date?: string
  due_date?: string
  grand_total?: number
  outstanding_amount?: number
  currency?: string
  status?: string
}

export interface ReturnRequest {
  name?: string
  return_request_id?: string
  customer_id?: string
  customer_name?: string
  date_of_request?: string
  reason_for_return?: string
  return_for_invoice_no?: string
  credit_note?: ReturnRequestCreditNote | null
  items?: ReturnRequestItem[]
  products?: ReturnRequestItem[]
}

export interface ReturnRequestsPagination {
  total_records?: number
  page_size?: number
  current_page?: number
  total_pages?: number
  has_next_page?: boolean
  has_previous_page?: boolean
  start_index?: number
  end_index?: number
}

export interface UseReturnRequestsParams {
  customerId?: string | null
  page?: number
  pageSize?: number
}

export interface CreateSalesOrderReturnProductInput {
  item_code: string
  item_name: string
  quantity: number
  uom: string
}

export interface CreateSalesOrderReturnInput {
  customerName: string
  returnForInvoiceNo?: string | null
  reasonForReturn: string
  dateOfRequest: string
  products: CreateSalesOrderReturnProductInput[]
  photos?: File[]
  customerSignature?: File | null
}

export interface CreateSalesOrderReturnResponse {
  status?: string
  message?: string
  return_request_name?: string
  customer_name?: string
  attachments?: string[]
  customer_signature?: string
}

export function useAllInvoices(params?: UseAllInvoicesParams) {
  const { user } = useAuth()
  const page = params?.page ?? 1
  const pageSize = params?.pageSize ?? 10
  const customerId = params?.customerId ?? user?.customerId ?? null

  const key = user ? ["allInvoices", customerId, page, pageSize, user.email] : null

  return useSWR(
    key,
    async () => {
      if (!user) return { invoices: [], pagination: {} as PaginationInfo }

      const search = new URLSearchParams({
        page: String(page),
        page_size: String(pageSize),
      })
      if (customerId) search.set("customer_id", customerId)

      const response = await apiClient.request<any>(
        `/api/method/prosessed_orderit.orderit.get_all_invoices?${search.toString()}`,
        {
          method: "GET",
        }
      )

      const raw = response?.message ?? response
      const invoices =
        (Array.isArray(raw?.invoices) && raw.invoices) ||
        (Array.isArray(raw?.items) && raw.items) ||
        (Array.isArray(raw) && raw) ||
        []

      const totalRecords =
        typeof raw?.total_invoice_count === "number"
          ? raw.total_invoice_count
          : typeof raw?.pagination?.total_records === "number"
            ? raw.pagination.total_records
            : typeof raw?.total_records === "number"
              ? raw.total_records
              : typeof raw?.totalRecords === "number"
                ? raw.totalRecords
                : typeof raw?.total === "number"
                  ? raw.total
                  : typeof response?.total_records === "number"
                    ? response.total_records
                    : undefined

      const hasNextPage =
        typeof raw?.pagination?.has_next_page === "boolean"
          ? raw.pagination.has_next_page
          : typeof totalRecords === "number"
            ? page * pageSize < totalRecords
          : typeof raw?.has_next_page === "boolean"
            ? raw.has_next_page
            : undefined

      const pagination: PaginationInfo = {
        total_records: totalRecords,
        has_next_page: hasNextPage,
      }

      return { invoices, pagination }
    },
    {
      revalidateOnFocus: false,
      keepPreviousData: true,
    }
  )
}

export function useReturnRequests(params?: UseReturnRequestsParams) {
  const { user } = useAuth()
  const page = params?.page ?? 1
  const pageSize = params?.pageSize ?? 10
  const customerId = params?.customerId ?? user?.customerId ?? null

  const key = user && customerId ? ["returnRequests", customerId, page, pageSize, user.email] : null

  return useSWR(
    key,
    async () => {
      if (!user || !customerId) {
        return {
          return_requests: [] as ReturnRequest[],
          pagination: {} as ReturnRequestsPagination,
        }
      }

      const search = new URLSearchParams({
        customer_id: customerId,
        page: String(page),
        page_size: String(pageSize),
      })

      const response = await apiClient.request<any>(
        `/api/method/prosessed_orderit.orderit.get_return_requests_list?${search.toString()}`,
        {
          method: "GET",
        }
      )

      const raw = response?.message ?? response

      return {
        return_requests: Array.isArray(raw?.return_requests) ? raw.return_requests : [],
        pagination:
          raw?.pagination && typeof raw.pagination === "object"
            ? (raw.pagination as ReturnRequestsPagination)
            : ({} as ReturnRequestsPagination),
      }
    },
    {
      revalidateOnFocus: false,
      keepPreviousData: true,
    }
  )
}

export async function createSalesOrderReturn(
  input: CreateSalesOrderReturnInput
): Promise<CreateSalesOrderReturnResponse> {
  const formData = new FormData()
  const customerName = String(input.customerName ?? "").trim()
  if (!customerName) {
    throw new Error("Missing required field: customer_name")
  }
  formData.append("customer_name", customerName)
  const invoiceNo = String(input.returnForInvoiceNo ?? "").trim()
  if (invoiceNo) {
    formData.append("return_for_invoice_no", invoiceNo)
  }
  formData.append("reason_for_return", input.reasonForReturn)
  formData.append("date_of_request", input.dateOfRequest)
  formData.append("products", JSON.stringify(input.products))

  
  for (const photo of input.photos ?? []) {
    formData.append("photos", photo)
  }

  if (input.customerSignature) {
    formData.append("customer_signature", input.customerSignature)
  }

  const candidateEndpoints = [
    "/api/method/prosessed_orderit.orderit_app.apis.returns.create_return_req.create_sales_order_return",
  ]

  let lastError: unknown = null

  for (const endpoint of candidateEndpoints) {
    try {
      const response = await apiClient.request<{ message?: CreateSalesOrderReturnResponse }>(endpoint, {
        method: "POST",
        body: formData,
      })

      const result = (response?.message ?? response) as CreateSalesOrderReturnResponse
      if (result?.status === "error") {
        throw new Error(result.message || "Failed to create return request.")
      }

      return result
    } catch (error) {
      lastError = error
    }
  }

  throw lastError instanceof Error ? lastError : new Error("Failed to create return request.")
}

export function useInvoiceDetails(invoiceId: string | null) {
  const { user } = useAuth()

  const key = user && invoiceId ? ["invoiceDetails", invoiceId, user.email] : null

  return useSWR(
    key,
    async () => {
      if (!user || !invoiceId) return null

      const response = await apiClient.request<any>(
        `/api/method/prosessed_orderit.orderit.get_invoice_details?invoice_id=${encodeURIComponent(invoiceId)}`,
        {
          method: "GET",
        }
      )

      return response?.message ?? null
    },
    { revalidateOnFocus: false }
  )
}

export type PricingRuleCard = {
  id: string
  title: string
  description: string
  schemeType: string
  validUpto: string | null
  bannerImage: string | null
}

const pricingRuleRows = (payload: unknown): Record<string, unknown>[] => {
  if (Array.isArray(payload)) {
    return payload.filter((row) => row && typeof row === "object") as Record<string, unknown>[]
  }
  if (!payload || typeof payload !== "object") return []
  const record = payload as Record<string, unknown>
  if (Array.isArray(record.data)) return pricingRuleRows(record.data)
  if (Array.isArray(record.items)) return pricingRuleRows(record.items)
  if (record.message) return pricingRuleRows(record.message)
  return []
}

/** Active pricing rules for the signed-in customer. Empty when the tenant has no such API. */
export function usePricingRules(enabled = true) {
  const { user } = useAuth()
  const key = user && enabled ? ["pricingRules", user.customerId] : null

  return useSWR(
    key,
    async (): Promise<PricingRuleCard[]> => {
      if (!user) return []
      const params = new URLSearchParams({
        active_only: "1",
        customer_id: user.customerId,
        page: "1",
        page_size: "20",
      })
      try {
        const response = await apiClient.request<unknown>(
          `/api/method/prosessed_orderit.orderit.get_pricing_rules?${params.toString()}`,
          { method: "GET", quiet: true }
        )
        return pricingRuleRows(response)
          .map((row) => {
            const id = String(row.id ?? row.name ?? "").trim()
            const title = String(row.banner_title || row.title || row.name || "").trim()
            if (!id || !title) return null
            const validUpto =
              typeof row.valid_upto === "string" && row.valid_upto.trim()
                ? row.valid_upto.trim()
                : null
            const bannerImage =
              typeof row.banner_image === "string" && row.banner_image.trim()
                ? row.banner_image.trim()
                : null
            return {
              id,
              title,
              description: String(row.description ?? "").trim(),
              schemeType: String(row.scheme_type ?? "").trim(),
              validUpto,
              bannerImage,
            }
          })
          .filter((row): row is PricingRuleCard => row != null)
      } catch {
        return []
      }
    },
    { revalidateOnFocus: false }
  )
}
