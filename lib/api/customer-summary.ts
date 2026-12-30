"use client"

import { useAuth } from "@/lib/auth/context"
import useSWR from "swr"
import { apiClient } from "./client"

export type CustomerOrderSummary = {
  customer_id?: string
  customer_name?: string
  delivery?: {
    next_delivery_date?: string | null
    order_deadline?: string | null
    delivery_lead_time_days?: number | null
    delivery_lead_time_source?: string | null
    order_cutoff_time?: string | null
    company_timezone?: string | null
  } | null
  credit?: {
    credit_limit?: number | null
    credit_used?: number | null
    available_credit?: number | null
  } | null
  cart?: {
    active_cart_id?: string | null
    items_in_cart?: number | null
    cart_value?: number | null
  } | null
}

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" ? (value as Record<string, unknown>) : null

const looksLikeSummary = (value: Record<string, unknown> | null): boolean => {
  if (!value || value.success === false) return false
  return Boolean(asRecord(value.delivery) || typeof value.customer_id === "string")
}

/** Accept the Frappe envelope and the documented `{ success, data }` body. */
export const unwrapSummary = (response: unknown): CustomerOrderSummary | null => {
  const root = asRecord(response)
  if (!root || root.success === false) return null

  const message = asRecord(root.message)
  const candidates = [
    asRecord(message?.data),
    asRecord(root.data),
    message,
    root,
  ]

  for (const candidate of candidates) {
    if (looksLikeSummary(candidate)) return candidate as CustomerOrderSummary
  }

  return null
}

const partValue = (
  parts: Intl.DateTimeFormatPart[],
  type: Intl.DateTimeFormatPartTypes
): string => parts.find((part) => part.type === type)?.value ?? ""

const zonedParts = (
  date: Date,
  timeZone: string | null | undefined,
  options: Intl.DateTimeFormatOptions
): Intl.DateTimeFormatPart[] => {
  try {
    return new Intl.DateTimeFormat("en-US", {
      ...options,
      timeZone: timeZone || undefined,
    }).formatToParts(date)
  } catch {
    return new Intl.DateTimeFormat("en-US", options).formatToParts(date)
  }
}

const formatClockFromDate = (date: Date, timeZone?: string | null): string | null => {
  const parts = zonedParts(date, timeZone, {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  })
  const hour = partValue(parts, "hour")
  const minute = partValue(parts, "minute")
  const dayPeriod = partValue(parts, "dayPeriod").toLowerCase()
  if (!hour || !minute || !dayPeriod) return null
  return `${hour}:${minute} ${dayPeriod}`
}

const formatWeekdayFromDate = (date: Date, timeZone?: string | null): string | null => {
  const weekday = partValue(
    zonedParts(date, timeZone, { weekday: "short" }),
    "weekday"
  )
  return weekday || null
}

/** "16:00:00" -> "4:00 pm" */
const formatCutoffTime = (cutoff: string): string | null => {
  const match = /^(\d{1,2}):(\d{2})/.exec(cutoff.trim())
  if (!match) return null

  const hour24 = Number(match[1])
  const minute = match[2]
  if (!Number.isInteger(hour24) || hour24 < 0 || hour24 > 23) return null

  const dayPeriod = hour24 >= 12 ? "pm" : "am"
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12
  return `${hour12}:${minute} ${dayPeriod}`
}

/** Date-only value stays on the API calendar day: "2026-12-11" -> "Fri 11 Dec". */
const formatDeliveryDay = (isoDate: string): string | null => {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate)
  if (!match) return null

  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12)
  )
  const parts = new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).formatToParts(date)

  const weekday = partValue(parts, "weekday")
  const day = partValue(parts, "day")
  const month = partValue(parts, "month")
  if (!weekday || !day || !month) return null
  return `${weekday} ${day} ${month}`
}

/** Header copy under Order by: "4:00 pm Wed for Fri 11 Dec delivery". */
export const formatOrderByLine = (
  summary: CustomerOrderSummary | null | undefined
): string | null => {
  const delivery = summary?.delivery
  if (!delivery) return null

  const timeZone = delivery.company_timezone
  const deadline = delivery.order_deadline ? new Date(delivery.order_deadline) : null
  const deadlineValid = Boolean(deadline && !Number.isNaN(deadline.getTime()))

  const cutoff = deadlineValid
    ? formatClockFromDate(deadline as Date, timeZone)
    : delivery.order_cutoff_time
      ? formatCutoffTime(delivery.order_cutoff_time)
      : null

  const deadlineDay = deadlineValid
    ? formatWeekdayFromDate(deadline as Date, timeZone)
    : null
  const deliveryDay = delivery.next_delivery_date
    ? formatDeliveryDay(delivery.next_delivery_date)
    : null

  if (!cutoff && !deliveryDay) return null
  if (cutoff && deadlineDay && deliveryDay) {
    return `${cutoff} ${deadlineDay} for ${deliveryDay} delivery`
  }
  if (cutoff && deliveryDay) return `${cutoff} for ${deliveryDay} delivery`
  if (deliveryDay) return `Next delivery ${deliveryDay}`
  if (cutoff && deadlineDay) return `${cutoff} ${deadlineDay}`
  return cutoff
}

export function useCustomerOrderSummary() {
  const { user } = useAuth()
  const key = user?.customerId
    ? (["customerOrderSummary", user.customerId, user.companyUrl] as const)
    : null

  return useSWR(
    key,
    async () => {
      if (!user?.customerId) return null
      try {
        const response = await apiClient.request<unknown>(
          "/api/method/prosessed_orderit.orderit_app.apis.customer.external.customer.get_customer_order_summary",
          {
            method: "POST",
            body: JSON.stringify({ customer_id: user.customerId }),
            quiet: true,
          }
        )
        return unwrapSummary(response)
      } catch {
        return null
      }
    },
    {
      revalidateOnFocus: false,
      shouldRetryOnError: false,
      dedupingInterval: 60_000,
    }
  )
}
