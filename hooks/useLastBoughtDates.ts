"use client"

import { useEffect, useMemo, useState } from "react"
import { adaptSalesOrderListRow } from "@/features/orders/my-orders-adapter"
import { fetchOrderDetailsOnce, useSalesPersonOrders } from "@/lib/api/hooks"
import { parseDisplayDate, toLocalISODate, toLocalISODateDaysAfter, toLocalISODateDaysAgo } from "@/lib/utils/date"

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" ? (value as Record<string, unknown>) : null

const asText = (value: unknown): string => (typeof value === "string" ? value.trim() : "")

const toIsoDate = (value: string): string => {
  const trimmed = value.trim()
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10)
  const dmy = trimmed.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/)
  if (dmy) {
    const [, day, month, year] = dmy
    return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`
  }
  const date = parseDisplayDate(trimmed)
  return date ? toLocalISODate(date) : ""
}

const orderDetailItemCodes = (detail: unknown): string[] => {
  const row = asRecord(detail)
  const raw = Array.isArray(row?.order_items)
    ? row.order_items
    : Array.isArray(row?.items)
      ? row.items
      : []
  return raw.map((item) => asText(asRecord(item)?.item_code)).filter(Boolean)
}

const orderDetailDate = (detail: unknown, fallback: string): string => {
  const row = asRecord(detail)
  return toIsoDate(asText(row?.order_date) || asText(row?.transaction_date) || fallback)
}

/** Latest order date per item code. Most-bought rows do not include a purchase date. */
export const useLastBoughtDates = (itemCodes: string[]): Record<string, string> => {
  const codesKey = itemCodes
    .map((code) => code.trim().toLowerCase())
    .filter(Boolean)
    .sort()
    .join("|")
  const wanted = useMemo(
    () => new Set(codesKey ? codesKey.split("|") : []),
    [codesKey]
  )
  const orderFrom = toLocalISODateDaysAgo(365)
  const orderTo = toLocalISODateDaysAfter(7)
  const { data: ordersData } = useSalesPersonOrders({
    page: 1,
    pageSize: 100,
    startDate: orderFrom,
    endDate: orderTo,
  })
  const [dates, setDates] = useState<Record<string, string>>({})

  useEffect(() => {
    setDates({})
    if (!wanted.size) return

    const orders = ((ordersData?.sales_orders ?? []) as unknown[])
      .map((row) => {
        const record = asRecord(row)
        if (!record) return null
        const adapted = adaptSalesOrderListRow(record)
        const workflow = asText(record.workflow_state).toLowerCase()
        if (!adapted.orderNo || !adapted.placedDate || workflow.includes("cancel")) return null
        return adapted
      })
      .filter((order): order is NonNullable<typeof order> => order != null)
      .sort((a, b) => b.placedDate.localeCompare(a.placedDate))

    if (!orders.length) return

    let cancelled = false
    const loadDates = async () => {
      const found: Record<string, string> = {}
      for (const order of orders.slice(0, 40)) {
        if (Object.keys(found).length === wanted.size) break
        try {
          const detail = await fetchOrderDetailsOnce(order.orderNo)
          if (cancelled) return
          const date = orderDetailDate(detail, order.placedDate)
          if (!date) continue
          for (const code of orderDetailItemCodes(detail)) {
            const key = code.toLowerCase()
            if (!wanted.has(key) || found[key]) continue
            found[key] = date
          }
        } catch {
          // A missing order detail leaves that order out of the last-bought lookup.
        }
      }
      if (!cancelled) setDates(found)
    }

    void loadDates()
    return () => {
      cancelled = true
    }
  }, [ordersData, wanted])

  return dates
}
