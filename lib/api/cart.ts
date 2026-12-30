"use client"

import type { AuthUser } from "@/lib/auth/types"
import { ApiError, apiClient } from "./client"

type CartRetryOptions = {
  /** Total attempts including the first. Default 4. */
  attempts?: number
  /** Base gap in ms; attempt n waits base * n. Default 280. */
  baseDelayMs?: number
}

/** Frappe often returns 417 when the cart APIs are hit too hard — retry briefly. */
/** The server's answer for a quotation that was ordered or emptied. */
export const isQuotationGone = (err: unknown): boolean =>
  /quotation\b.*\b(not found|does not exist)|invalid quotation/i.test(
    err instanceof Error ? err.message : String(err ?? "")
  )

const withCartRetry = async <T,>(
  fn: () => Promise<T>,
  options?: CartRetryOptions
): Promise<T> => {
  const maxAttempts = Math.max(1, options?.attempts ?? 4)
  const baseDelayMs = options?.baseDelayMs ?? 280
  let lastError: unknown
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (attempt > 0) {
      await new Promise((r) => setTimeout(r, baseDelayMs * attempt))
    }
    try {
      return await fn()
    } catch (err) {
      lastError = err
      // Retrying cannot bring a quotation back.
      if (isQuotationGone(err)) throw err
      const status = err instanceof ApiError ? err.status : 0
      if (status !== 417 && status !== 429 && status !== 502 && status !== 503) {
        throw err
      }
    }
  }
  if (lastError instanceof ApiError && lastError.status === 417) {
    throw new ApiError(
      417,
      "Server is busy updating the cart. Please try again."
    )
  }
  throw lastError
}

/* =========================
   CART ITEM (REQUEST)
========================= */
export interface CartItem {
  item_code: string
  qty: number
  rate: number
  warehouse: string
  uom?: string
  discount_percentage?: number
  discount_amount?: number
  custom_quotation_item_details?: string
  /** Local only: the page recalculated the rate. Never sent to the server. */
  client_rate?: boolean
}

/* =========================
   CREATE CART
========================= */
export interface CreateCartParams {
  items: CartItem[]
  customer_address?: string
  shipping_address_name?: string
  apply_discount_on?: "Net Total" | "Grand Total"
  additional_discount_percentage?: number
  discount_amount?: number
  payment_terms_template?: string
  coupon_code?: string
  trip_id?: string
  custom_order_source?: "B2B Portal" | string
}

export interface CartResponse {
  status: "success" | "error"
  message: string
  quotation_id?: {
    name: string
    party_name: string
    company: string
    transaction_date: string
    valid_till: string
    grand_total: number
    workflow_state: string
    docstatus: number
  } | null
}

/* =========================
   CART ITEM (RESPONSE)
========================= */
export interface CartItemResponse {
  name: string
  item_code: string
  item_name: string
  qty: number
  rate: number
  uom: string
  amount: number
  warehouse: string
  discount_percentage: number
  discount_amount: number
  item_group: string
  image?: string
  price_list_rate: number
  custom_quotation_item_details?: string
}

/* =========================
   GET CART RESPONSE (get_cart_v2 – product pages, header, etc.)
========================= */
export interface GetCartResponse {
  cart: {
    name: string
    party_name: string
    company: string
    customer_address?: string
    shipping_address_name?: string
    apply_discount_on?: string
    additional_discount_percentage?: number
    discount_amount?: number
    grand_total: number
    workflow_state: string
    payment_terms_template?: string
    pricing_rules?: any[]
    items: CartItemResponse[]
  } | null
}

/* =========================
   FULL CART ITEM (get_full_cart response – cart page & sidebar)
========================= */
export interface FullCartItemResponse extends CartItemResponse {
  description?: string
  net_rate?: number
  net_amount?: number
  base_rate?: number
  base_amount?: number
  stock_uom?: string
  conversion_factor?: number
  stock_qty?: number
  brand?: string | null
  item_tax_rate?: string
  item_tax_template?: string
  pricing_rules?: unknown
}

/* =========================
   FULL CART (get_full_cart – cart page & sidebar only)
========================= */
export interface FullCartTax {
  name: string
  charge_type: string
  account_head: string
  description: string
  rate: number
  tax_amount: number
  total: number
  base_tax_amount: number
  base_total: number
}

export interface GetFullCartResponse {
  cart: {
    name: string
    party_name: string
    company: string
    currency?: string
    conversion_rate?: number
    customer_address?: string
    shipping_address_name?: string
    apply_discount_on?: string
    additional_discount_percentage?: number
    discount_amount?: number
    total?: number
    net_total?: number
    base_net_total?: number
    grand_total: number
    base_grand_total?: number
    rounded_total?: number
    total_taxes_and_charges?: number
    total_qty?: number
    total_net_weight?: number
    in_words?: string
    custom_quotation_detail_notes?: string
    pricing_rules?: unknown[]
    payment_terms_template?: string
    workflow_state: string
    taxes_and_charges?: string
    taxes?: FullCartTax[]
    items: FullCartItemResponse[]
  } | null
}

/* =========================
   MODIFY CART
========================= */
export interface ModifyCartParams {
  quotation_id: string
  update_parent?: Record<string, any>
  update_item?: { item_id: string; [key: string]: any }
  delete_item?: { item_id: string }
  add_item?: CartItem
  add_items?: CartItem[]
}

export interface ModifyCartResponse {
  status: "success" | "error"
  quotation?: GetCartResponse["cart"] | null
  message?: string
}

/* =========================
   SUBMIT CART
========================= */
export interface SubmitCartParams {
  quotation_id: string
  signature_base64?: string
  /**
   * Backend toggle: create Sales Order vs create Quotation.
   * Expected shape (from backend): { create_order: 1|0, create_quote: 1|0 }
   */
  order_quote_logic?: {
    create_order?: number | null
    create_quote?: number | null
  } | null
}

export interface SubmitCartResponse {
  status: "success" | "error" | "info"
  message: string
  quotation_id: string
  workflow_state: string
  signature_url?: string
}

/* =========================
   CREATE SALES ORDER FROM CART
========================= */
export interface CreateSalesOrderFromCartParams {
  quotation_id: string
  /** Optional — omit rather than sending placeholder/fake coordinates. */
  latitude?: string
  longitude?: string
  /** Expected format: YYYY-MM-DD */
  delivery_date: string
  custom_order_source?: "App" | string
  /** Customer's purchase order number. */
  po_no?: string
}

export interface CreateSalesOrderFromCartResponse {
  status: "success" | "error" | "info"
  message: string
  order_id?: string
  sales_order_id?: string
  workflow_state?: string
}

/* =========================
   API HELPERS
========================= */

/** Frappe may return the payload at top-level or under `message`. */
export const unwrapCartApiPayload = (
  response: unknown
): Record<string, unknown> => {
  if (!response || typeof response !== "object") return {}
  const root = response as Record<string, unknown>
  const nested = root.message
  if (nested && typeof nested === "object" && !Array.isArray(nested)) {
    const msg = nested as Record<string, unknown>
    if (
      "status" in msg ||
      "quotation_id" in msg ||
      "quotation" in msg ||
      "order_id" in msg ||
      "sales_order_id" in msg
    ) {
      return msg
    }
  }
  return root
}

/**
 * Cart APIs often return HTTP 200 with `{ status: "error", message: "..." }`
 * (e.g. frozen customer). Treat that as a thrown Error so UI can toast it.
 */
export const assertCartApiOk = (
  response: unknown,
  fallback = "Cart request failed"
): Record<string, unknown> => {
  const payload = unwrapCartApiPayload(response)
  if (payload.status === "error") {
    const msg =
      typeof payload.message === "string" && payload.message.trim()
        ? payload.message.trim()
        : fallback
    throw new Error(msg)
  }
  return payload
}

/* =========================
   API FUNCTIONS
========================= */
export async function createCart(
  params: CreateCartParams,
  user: AuthUser
): Promise<CartResponse> {
  if (!user) throw new Error("User not authenticated")

  const response = await withCartRetry(() =>
    apiClient.request<CartResponse>(
      "/api/method/prosessed_orderit.orderit.create_cart_quotation",
      {
        method: "POST",
        body: JSON.stringify({
          customer_id: user.customerId,
          company: user.companyName,
          ...params,
          custom_order_source: "B2B Portal",
        }),
      }
    )
  )
  assertCartApiOk(response, "Could not create cart")
  return response
}

export async function getCart(
  quotationId: string | undefined,
  customerId: string | undefined,
  user: AuthUser,
  retry?: CartRetryOptions
): Promise<GetCartResponse> {
  if (!user) throw new Error("User not authenticated")

  return withCartRetry(
    () =>
      apiClient.request<GetCartResponse>(
        "/api/method/prosessed_orderit.orderit.get_cart_v2",
        {
          method: "POST",
          body: JSON.stringify({
            quotation: quotationId,
            customer_id: customerId || user.customerId,
          }),
        }
      ),
    retry
  )
}

/** Use on cart page and cart sidebar when showing cart details (after add/remove/modify). */
export async function getFullCart(
  quotationId: string | undefined,
  customerId: string | undefined,
  user: AuthUser
): Promise<GetFullCartResponse> {
  if (!user) throw new Error("User not authenticated")

  return withCartRetry(() =>
    apiClient.request<GetFullCartResponse>(
      "/api/method/prosessed_orderit.orderit.get_full_cart",
      {
        method: "POST",
        body: JSON.stringify({
          quotation: quotationId,
          customer_id: customerId || user.customerId,
        }),
      }
    )
  )
}

export async function modifyCart(
  params: ModifyCartParams,
  user: AuthUser,
  retry?: CartRetryOptions
): Promise<ModifyCartResponse> {
  if (!user) throw new Error("User not authenticated")

  const body: any = {
    quotation_id: params.quotation_id,
  }

  if (params.update_parent)
    body.update_parent = JSON.stringify(params.update_parent)
  if (params.update_item)
    body.update_item = JSON.stringify(params.update_item)
  if (params.delete_item)
    body.delete_item = JSON.stringify(params.delete_item)
  if (params.add_item)
    body.add_item = JSON.stringify(params.add_item)
  if (params.add_items)
    body.add_items = JSON.stringify(params.add_items)

  const response = await withCartRetry(
    () =>
      apiClient.request<ModifyCartResponse>(
        "/api/method/prosessed_orderit.orderit.modify_cart_v3",
        {
          method: "POST",
          body: JSON.stringify(body),
        }
      ),
    retry
  )
  assertCartApiOk(response, "Could not update cart")
  return response
}

export async function submitCart(
  params: SubmitCartParams,
  user: AuthUser
): Promise<SubmitCartResponse> {
  if (!user) throw new Error("User not authenticated")

  const response = await apiClient.request<SubmitCartResponse>(
    "/api/method/prosessed_orderit.orderit.submit_cart_quotation",
    {
      method: "POST",
      body: JSON.stringify(params),
    }
  )
  assertCartApiOk(response, "Could not submit cart")
  return response
}

export async function createSalesOrderFromCart(
  params: CreateSalesOrderFromCartParams,
  user: AuthUser
): Promise<CreateSalesOrderFromCartResponse> {
  if (!user) throw new Error("User not authenticated")

  const latitude = typeof params.latitude === "string" ? params.latitude.trim() : ""
  const longitude = typeof params.longitude === "string" ? params.longitude.trim() : ""

  const body: Record<string, string> = {
    quotation_id: params.quotation_id,
    delivery_date: params.delivery_date,
  }
  if (params.custom_order_source) {
    body.custom_order_source = params.custom_order_source
  }
  if (params.po_no?.trim()) {
    body.po_no = params.po_no.trim()
  }
  // Only send real coordinates — never invent placeholder locations.
  if (latitude && longitude) {
    body.latitude = latitude
    body.longitude = longitude
  }

  const response = await apiClient.request<CreateSalesOrderFromCartResponse>(
    "/api/method/prosessed_orderit.orderit.create_sales_order_from_cart",
    {
      method: "POST",
      body: JSON.stringify(body),
    }
  )
  assertCartApiOk(response, "Could not place order")
  return response
}
