export type KnownOrderStatus =
  | "Reviewing"
  | "Order Confirmed"
  | "Invoiced"
  | "Ready to Pick Up"
  | "Delivered"

/** A portal status, or the server's own status text when the portal has no name for it. */
export type MyOrderStatus = KnownOrderStatus | (string & {})

export type MyOrderItem = {
  itemCode: string
  name: string
  imageUrl?: string
  qty: number
  uom?: string
  rate?: number
  /** The server marked this line as free goods. */
  isFree?: boolean
}

export type MyOrder = {
  orderNo: string
  placedDate: string
  expectedOrDeliveredDate: string | null
  status: MyOrderStatus
  total: number
  shipToName: string
  items: MyOrderItem[]
  /** Line count from list API when items[] not yet enriched. */
  itemCount?: number
  hasInvoice: boolean
  currency?: string
}

export type MyOrdersQuick = "" | "7" | "30" | "m" | "90"

export type MyOrdersTotalFilter = "any" | "u50" | "50" | "100" | "200"

export type MyOrdersFilters = {
  from: string
  to: string
  quick: MyOrdersQuick
  q: string
  statuses: MyOrderStatus[]
  total: MyOrdersTotalFilter
  inv: boolean
  page: number
  per: 5 | 10 | 20
}

export const STATUS_LABELS: Record<KnownOrderStatus, string> = {
  Reviewing: "Reviewing",
  "Order Confirmed": "Order confirmed",
  Invoiced: "Invoiced",
  "Ready to Pick Up": "Ready to pick up",
  Delivered: "Delivered",
}

export const STATUS_LIST: KnownOrderStatus[] = [
  "Reviewing",
  "Order Confirmed",
  "Invoiced",
  "Ready to Pick Up",
  "Delivered",
]

export const statusLabel = (status: MyOrderStatus): string =>
  (STATUS_LABELS as Record<string, string>)[status] ?? status

export const TOTAL_OPTIONS: [MyOrdersTotalFilter, string][] = [
  ["any", "Any amount"],
  ["u50", "Under $50"],
  ["50", "$50 – $100"],
  ["100", "$100 – $200"],
  ["200", "$200 & above"],
]

export const TRACK_STEPS = [
  "Order placed",
  "Order confirmed",
  "Dispatched",
  "Delivered",
] as const