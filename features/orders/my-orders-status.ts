import { formatDate, parseDisplayDate } from "@/lib/utils/date"
import type { MyOrder, MyOrderStatus } from "./my-orders-types"
import { STATUS_LIST, statusLabel } from "./my-orders-types"

export const hasInvoiceStatus = (status: MyOrderStatus): boolean =>
  ["Invoiced", "Ready to Pick Up", "Delivered"].includes(status)

/**
 * Statuses are server driven: exact matches get the portal's name, anything else
 * is shown as the server sent it. Returns "" when there is no status at all.
 */
export const mapWorkflowToMyOrderStatus = (workflow: string | null): MyOrderStatus => {
  const raw = String(workflow ?? "").trim()
  const key = raw.toLowerCase()
  // ERPNext's own name for a fully delivered and billed order.
  if (key === "completed") return "Delivered"
  return STATUS_LIST.find((status) => status.toLowerCase() === key) ?? raw
}

export const formatOrderDateShort = (iso: string | null | undefined): string => {
  const d = parseDisplayDate(iso)
  if (!d) return "—"
  // Same portal pattern without year when used in headlines: 13 Nov
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })
}

export const formatOrderDateLong = (iso: string | null | undefined): string =>
  formatDate(iso)

/** Order Details status band: `13 November` ({D MMMM}). */
export const formatOrderDateBand = (iso: string | null | undefined): string => {
  const d = parseDisplayDate(iso)
  if (!d) return "—"
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "long" })
}

const headlineFor = (
  status: MyOrderStatus,
  deliv: string | null | undefined,
  fmt: (date: string | null | undefined) => string
): { title: string; sub: string } => {
  switch (status) {
    case "Reviewing":
      return {
        title: "Order under review",
        sub: "We are reviewing your order. We will confirm it shortly.",
      }
    case "Order Confirmed":
      return {
        title: "Order confirmed",
        sub: `Expected delivery by ${fmt(deliv)}`,
      }
    case "Invoiced":
      return {
        title: "Order invoiced",
        sub: `Invoice raised · Expected delivery by ${fmt(deliv)}`,
      }
    case "Ready to Pick Up":
      return {
        title: "Ready to pick up",
        sub: "Your order is packed and ready for collection.",
      }
    case "Delivered":
      return {
        title: `Delivered ${fmt(deliv)}`,
        sub: "Your order has been delivered.",
      }
    default:
      return { title: status, sub: "" }
  }
}

export const getHeadline = (order: MyOrder): { title: string; sub: string } =>
  headlineFor(order.status, order.expectedOrDeliveredDate, formatOrderDateShort)

/** Order Details page status band copy (long month in date phrases). */
export const getOrderDetailsHeadline = (args: {
  status: MyOrderStatus
  deliveredOrExpectedDate: string | null
}): { title: string; sub: string } =>
  headlineFor(args.status, args.deliveredOrExpectedDate, formatOrderDateBand)

export const trackReached = (status: MyOrderStatus): number => {
  const map: Partial<Record<string, number>> = {
    Reviewing: 1,
    "Order Confirmed": 2,
    Invoiced: 3,
    "Ready to Pick Up": 3,
    Delivered: 4,
  }
  return map[status] ?? 1
}

export const statusLabelForTrack = (status: MyOrderStatus): string => statusLabel(status)