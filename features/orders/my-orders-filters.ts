import { formatDate, toLocalISODate, toLocalISODateDaysAfter } from "@/lib/utils/date"
import type { MyOrder, MyOrdersFilters, MyOrderStatus, MyOrdersQuick } from "./my-orders-types"
import { TOTAL_OPTIONS } from "./my-orders-types"
import { hasInvoiceStatus } from "./my-orders-status"
import { isIsoDate } from "@/lib/orders/date-range"

export const DATE_QUICK_LABELS: Record<Exclude<MyOrdersQuick, "">, string> = {
  "7": "Last 7 days",
  "30": "Last 30 days",
  m: "This month",
  "90": "Last 3 months",
}

export const getQuickRangeFrom = (quick: Exclude<MyOrdersQuick, "">, today = new Date()): string => {
  if (quick === "7") {
    const d = new Date(today)
    d.setDate(d.getDate() - 7)
    return toLocalISODate(d)
  }
  if (quick === "30") {
    const d = new Date(today)
    d.setDate(d.getDate() - 30)
    return toLocalISODate(d)
  }
  if (quick === "m") {
    return toLocalISODate(new Date(today.getFullYear(), today.getMonth(), 1))
  }
  const d = new Date(today)
  d.setMonth(d.getMonth() - 3)
  return toLocalISODate(d)
}

export const defaultMyOrdersFilters = (): MyOrdersFilters => {
  const to = toLocalISODate()
  const from = getQuickRangeFrom("90")
  return {
    from,
    to,
    quick: "90",
    q: "",
    statuses: [],
    total: "any",
    inv: false,
    page: 1,
    per: 10,
  }
}

const parsePer = (value: string | null): 5 | 10 | 20 => {
  const n = Number(value)
  if (n === 5 || n === 10 || n === 20) return n
  return 10
}

const parseStatuses = (raw: string | null): MyOrderStatus[] => {
  if (!raw?.trim()) return []
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
}

const isQuickPreset = (raw: string | null): raw is Exclude<MyOrdersQuick, ""> =>
  raw === "7" || raw === "30" || raw === "m" || raw === "90"

export const parseMyOrdersFiltersFromSearchParams = (sp: URLSearchParams): MyOrdersFilters => {
  const quickParam = sp.get("quick")
  const fromRaw = sp.get("from")
  const toRaw = sp.get("to")
  const fromParam = fromRaw && isIsoDate(fromRaw) ? fromRaw : null
  const toParam = toRaw && isIsoDate(toRaw) ? toRaw : null

  // Prefer explicit quick preset over from/to (clear-all and quick buttons write both).
  let quick: MyOrdersQuick = ""
  let from: string
  let to: string
  if (isQuickPreset(quickParam)) {
    quick = quickParam
    from = getQuickRangeFrom(quickParam)
    to = toLocalISODate()
  } else if (fromParam || toParam) {
    quick = ""
    from = fromParam || getQuickRangeFrom("90")
    to = toParam || toLocalISODate()
  } else {
    const base = defaultMyOrdersFilters()
    quick = base.quick
    from = base.from
    to = base.to
  }

  const totalRaw = sp.get("total")
  const total =
    totalRaw === "u50" || totalRaw === "50" || totalRaw === "100" || totalRaw === "200"
      ? totalRaw
      : "any"

  return {
    from,
    to,
    quick,
    q: sp.get("q") ?? "",
    statuses: parseStatuses(sp.get("status")),
    total,
    inv: sp.get("inv") === "1",
    page: Math.max(1, Number(sp.get("page")) || 1),
    per: parsePer(sp.get("per")),
  }
}

export const myOrdersFiltersToQuery = (f: MyOrdersFilters): URLSearchParams => {
  const sp = new URLSearchParams()
  // Default Last 3 months → omit date/quick from URL so Clear all lands on clean /orders
  const isDefaultQuick = f.quick === "90"
  if (!isDefaultQuick) {
    if (f.quick) {
      sp.set("quick", f.quick)
    } else {
      if (f.from) sp.set("from", f.from)
      if (f.to) sp.set("to", f.to)
    }
  }
  if (f.q) sp.set("q", f.q)
  if (f.statuses.length) sp.set("status", f.statuses.join(","))
  if (f.total !== "any") sp.set("total", f.total)
  if (f.inv) sp.set("inv", "1")
  if (f.page > 1) sp.set("page", String(f.page))
  if (f.per !== 10) sp.set("per", String(f.per))
  return sp
}

export const countActiveSidebarFilters = (f: MyOrdersFilters): number =>
  f.statuses.length +
  (f.total !== "any" ? 1 : 0) +
  (f.inv ? 1 : 0) +
  (f.quick !== "90" ? 1 : 0)

const inTotalBand = (order: MyOrder, key: MyOrdersFilters["total"]): boolean => {
  if (key === "any") return true
  const t = order.total
  if (key === "u50") return t < 50
  if (key === "50") return t >= 50 && t < 100
  if (key === "100") return t >= 100 && t < 200
  return t >= 200
}

const matchesSearch = (order: MyOrder, q: string): boolean => {
  const words = q
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
  if (!words.length) return true
  const haystack = `${order.orderNo} ${order.items.map((i) => i.name).join(" ")}`.toLowerCase()
  return words.every((w) => haystack.includes(w))
}

const inDateRange = (order: MyOrder, from: string, to: string): boolean => {
  const d = order.placedDate.slice(0, 10)
  if (!d) return true
  if (from && d < from) return false
  // Allow a short pad past `to` — place-order used tomorrow as delivery/transaction_date.
  const toPad = to ? toLocalISODateDaysAfter(7, to) : to
  if (toPad && d > toPad) return false
  return true
}

export type MyOrderFilterSkip = "date" | "q" | "status" | "total" | "inv"

export const passesMyOrderClientFilters = (
  order: MyOrder,
  filters: MyOrdersFilters,
  skip?: MyOrderFilterSkip
): boolean => {
  if (skip !== "date" && !inDateRange(order, filters.from, filters.to)) return false
  if (skip !== "q" && !matchesSearch(order, filters.q)) return false
  if (skip !== "status" && filters.statuses.length && !filters.statuses.includes(order.status))
    return false
  if (skip !== "total" && !inTotalBand(order, filters.total)) return false
  if (
    skip !== "inv" &&
    filters.inv &&
    !hasInvoiceStatus(order.status) &&
    !order.hasInvoice
  ) {
    return false
  }
  return true
}

export const applyClientMyOrderFilters = (
  orders: MyOrder[],
  filters: MyOrdersFilters
): MyOrder[] =>
  orders
    .filter((o) => passesMyOrderClientFilters(o, filters))
    .sort((a, b) => b.placedDate.localeCompare(a.placedDate))

export const pages = (cur: number, totalPages: number): (number | "…")[] => {
  if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1)
  const set = new Set<number>([1, totalPages, cur - 1, cur, cur + 1])
  if (cur <= 3) {
    set.add(2)
    set.add(3)
    set.add(4)
  }
  if (cur >= totalPages - 2) {
    set.add(totalPages - 1)
    set.add(totalPages - 2)
    set.add(totalPages - 3)
  }
  const sorted = [...set].filter((x) => x >= 1 && x <= totalPages).sort((a, b) => a - b)
  const out: (number | "…")[] = []
  sorted.forEach((x, i) => {
    if (i && x - sorted[i - 1] > 1) out.push("…")
    out.push(x)
  })
  return out
}

export const totalOptionLabel = (key: MyOrdersFilters["total"]): string =>
  TOTAL_OPTIONS.find(([k]) => k === key)?.[1] ?? key

export const dateChipLabel = (f: MyOrdersFilters): string => {
  if (f.quick && f.quick in DATE_QUICK_LABELS) {
    return DATE_QUICK_LABELS[f.quick as Exclude<MyOrdersQuick, "">]
  }
  return `${formatDate(f.from)} – ${formatDate(f.to)}`
}