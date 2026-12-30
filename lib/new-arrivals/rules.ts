import { toLocalISODate } from "@/lib/utils/date"

export const NEW_ARRIVALS_WINDOW_MONTHS = 2

export type NewArrivalsWindow = {
  from: string
  to: string
}

export type PurchaseReceiptLine = {
  item_code: string
  item_name?: string
  item_group?: string
  warehouse?: string
  qty: number
  posting_date: string
  docstatus: number
  company: string
  purchase_receipt?: string
}

export type NewArrivalRecord = {
  item_code: string
  item_name: string
  item_group: string
  warehouse: string
  received_qty: number
  arrival_date: string
  purchase_receipt: string
  raw: Record<string, unknown>
}

export type NewArrivalQuery = {
  search?: string
  item_group?: string
  warehouse?: string
  page?: number
  page_size?: number
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/

export const asDay = (value: unknown): string => {
  if (typeof value !== "string") return ""
  const day = value.trim().slice(0, 10)
  return ISO_DAY.test(day) ? day : ""
}

const shiftCalendarMonths = (isoDay: string, months: number): string => {
  const year = Number(isoDay.slice(0, 4))
  const month = Number(isoDay.slice(5, 7))
  const day = Number(isoDay.slice(8, 10))
  const target = new Date(year, month - 1 + months, 1)
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate()
  target.setDate(Math.min(day, lastDay))
  return toLocalISODate(target)
}

/** Last 2 calendar months through today, inclusive. */
export const defaultNewArrivalsWindow = (today: string = toLocalISODate()): NewArrivalsWindow => ({
  from: shiftCalendarMonths(today, -NEW_ARRIVALS_WINDOW_MONTHS),
  to: today,
})

export const isDayInWindow = (day: string, window: NewArrivalsWindow): boolean =>
  Boolean(day) && day >= window.from && day <= window.to

const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "")

const qtyOf = (value: unknown): number => {
  const parsed = typeof value === "number" ? value : Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

export const compareNewArrivals = (a: NewArrivalRecord, b: NewArrivalRecord): number => {
  if (a.arrival_date !== b.arrival_date) return a.arrival_date < b.arrival_date ? 1 : -1
  return a.item_code.localeCompare(b.item_code)
}

const mergeReceiptIds = (current: string, next: string): string => {
  const ids = new Set(
    `${current},${next}`
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean)
  )
  return [...ids].join(",")
}

/**
 * Group submitted purchase-receipt lines into unique items.
 * Draft or cancelled receipts, other companies, and dates outside the window are left out.
 */
export const groupSubmittedReceiptLines = (
  lines: PurchaseReceiptLine[],
  options: {
    company: string
    window: NewArrivalsWindow
    warehouse?: string
  }
): NewArrivalRecord[] => {
  const company = options.company.trim()
  const warehouse = options.warehouse?.trim() || ""
  const grouped = new Map<string, NewArrivalRecord>()

  for (const line of lines) {
    if (line.docstatus !== 1) continue
    if (company && line.company.trim() !== company) continue
    const postingDate = asDay(line.posting_date)
    if (!isDayInWindow(postingDate, options.window)) continue
    const lineWarehouse = text(line.warehouse)
    if (warehouse && lineWarehouse && lineWarehouse !== warehouse) continue

    const itemCode = text(line.item_code)
    if (!itemCode) continue

    const existing = grouped.get(itemCode)
    if (!existing) {
      grouped.set(itemCode, {
        item_code: itemCode,
        item_name: text(line.item_name) || itemCode,
        item_group: text(line.item_group),
        warehouse: lineWarehouse,
        received_qty: qtyOf(line.qty),
        arrival_date: postingDate,
        purchase_receipt: text(line.purchase_receipt),
        raw: { ...line },
      })
      continue
    }

    existing.received_qty += qtyOf(line.qty)
    if (postingDate > existing.arrival_date) existing.arrival_date = postingDate
    existing.purchase_receipt = mergeReceiptIds(existing.purchase_receipt, text(line.purchase_receipt))
    if (!existing.item_name && text(line.item_name)) existing.item_name = text(line.item_name)
    if (!existing.item_group && text(line.item_group)) existing.item_group = text(line.item_group)
  }

  return [...grouped.values()].sort(compareNewArrivals)
}

export const recordFromArrivalRow = (row: Record<string, unknown>): NewArrivalRecord | null => {
  const itemCode = text(row.item_code) || text(row.name)
  if (!itemCode) return null
  return {
    item_code: itemCode,
    item_name: text(row.item_name) || itemCode,
    item_group: text(row.item_group),
    warehouse: text(row.warehouse),
    received_qty: qtyOf(row.received_qty),
    arrival_date: asDay(row.arrival_date),
    purchase_receipt: text(row.purchase_receipt),
    raw: row,
  }
}

/** Collapse API rows that already represent arrivals, keeping the receipt rules. */
export const normalizeArrivalRows = (
  rows: Record<string, unknown>[],
  window: NewArrivalsWindow
): NewArrivalRecord[] => {
  const grouped = new Map<string, NewArrivalRecord>()

  for (const row of rows) {
    const record = recordFromArrivalRow(row)
    if (!record) continue
    if (record.arrival_date && !isDayInWindow(record.arrival_date, window)) continue

    const existing = grouped.get(record.item_code)
    if (!existing) {
      grouped.set(record.item_code, record)
      continue
    }

    existing.received_qty += record.received_qty
    if (record.arrival_date > existing.arrival_date) {
      existing.arrival_date = record.arrival_date
      existing.raw = { ...existing.raw, ...record.raw, arrival_date: record.arrival_date }
    }
    existing.purchase_receipt = mergeReceiptIds(existing.purchase_receipt, record.purchase_receipt)
    existing.raw = {
      ...existing.raw,
      received_qty: existing.received_qty,
      arrival_date: existing.arrival_date,
      purchase_receipt: existing.purchase_receipt,
    }
  }

  return [...grouped.values()].sort(compareNewArrivals)
}

export const collectVisibleItemGroups = (
  nodes: Array<{ value?: string; title?: string; children?: unknown[] }> | undefined
): Set<string> => {
  const groups = new Set<string>()
  const walk = (list: Array<{ value?: string; title?: string; children?: unknown[] }> | undefined) => {
    if (!list) return
    for (const node of list) {
      const value = text(node.value) || text(node.title)
      if (value) groups.add(value)
      if (Array.isArray(node.children)) {
        walk(node.children as Array<{ value?: string; title?: string; children?: unknown[] }>)
      }
    }
  }
  walk(nodes)
  return groups
}

/** Hide items whose group is outside the customer's item-group tree. An empty tree does not hide the list. */
export const filterCustomerVisibleArrivals = (
  items: NewArrivalRecord[],
  visibleGroups: Set<string>
): NewArrivalRecord[] => {
  if (visibleGroups.size === 0) return items
  return items.filter((item) => !item.item_group || visibleGroups.has(item.item_group))
}

export const filterNewArrivals = (
  items: NewArrivalRecord[],
  query: Pick<NewArrivalQuery, "search" | "item_group" | "warehouse">
): NewArrivalRecord[] => {
  const search = query.search?.trim().toLowerCase() || ""
  const itemGroup = query.item_group?.trim() || ""
  const warehouse = query.warehouse?.trim() || ""

  return items.filter((item) => {
    if (itemGroup && item.item_group !== itemGroup) return false
    if (warehouse && item.warehouse && item.warehouse !== warehouse) return false
    if (!search) return true
    return (
      item.item_code.toLowerCase().includes(search) ||
      item.item_name.toLowerCase().includes(search)
    )
  })
}

export const paginateNewArrivals = (
  items: NewArrivalRecord[],
  page: number,
  pageSize: number
): {
  items: NewArrivalRecord[]
  pagination: {
    total_records: number
    page_size: number
    current_page: number
    total_pages: number
    has_next_page: boolean
    has_previous_page: boolean
  }
} => {
  const safePage = Number.isFinite(page) && page > 0 ? Math.floor(page) : 1
  const safeSize = Number.isFinite(pageSize) && pageSize > 0 ? Math.min(Math.floor(pageSize), 100) : 20
  const total = items.length
  const totalPages = Math.max(1, Math.ceil(total / safeSize) || 1)
  const current = Math.min(safePage, totalPages)
  const start = (current - 1) * safeSize
  return {
    items: items.slice(start, start + safeSize),
    pagination: {
      total_records: total,
      page_size: safeSize,
      current_page: current,
      total_pages: totalPages,
      has_next_page: current * safeSize < total,
      has_previous_page: current > 1,
    },
  }
}

export const arrivalRowsForListing = (items: NewArrivalRecord[]): Record<string, unknown>[] =>
  items.map((item) => ({
    ...item.raw,
    item_code: item.item_code,
    item_name: item.item_name,
    item_group: item.item_group,
    warehouse: item.warehouse,
    received_qty: item.received_qty,
    arrival_date: item.arrival_date,
    purchase_receipt: item.purchase_receipt,
  }))
