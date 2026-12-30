import type { MyOrderStatus } from "./my-orders-types"

export type OrderDetailsScheme = {
  /** Flag text e.g. "2+1" */
  flagLabel: string
  buy: number
  free: number
  freeUnitsIncluded: number
}

export type OrderDetailsOfferedItem = {
  name: string
  qty: number
}

export type OrderDetailsItem = {
  productId: string
  name: string
  imageUrl?: string
  qty: number
  unit: string
  unitPrice: number
  /** The server marked this line as free goods. */
  isFree?: boolean
  lineAmount: number
  /** Percent as charged on this line (e.g. 10). Null when unknown. */
  gstRate: number | null
  gstFree: boolean
  scheme: OrderDetailsScheme | null
  offeredItem: OrderDetailsOfferedItem | null
}

export type OrderDetailsTaxInfo = {
  /** Primary line under Tax information (no invented rates). */
  primary: string
  /** Secondary muted line. */
  secondary: string
}

export type OrderDetailsView = {
  orderNo: string
  placedDate: string
  deliveredOrExpectedDate: string | null
  status: MyOrderStatus
  shipToAddress: string
  warehouseName: string
  /** Present only when an invoice exists / status allows viewing. */
  invoiceUrl: string | null
  /** Invoice docname when API provides one (for PDF fetch). */
  invoiceId: string | null
  discountTotal: number
  gstTotal: number
  itemSubtotal: number
  grandTotal: number
  currency?: string
  taxInfo: OrderDetailsTaxInfo
  items: OrderDetailsItem[]
}
