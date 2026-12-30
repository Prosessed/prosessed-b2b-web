import type { ServerSession } from "@/lib/server/session"
import {
  arrivalRowsForListing,
  defaultNewArrivalsWindow,
  filterNewArrivals,
  normalizeArrivalRows,
  paginateNewArrivals,
  type NewArrivalQuery,
} from "@/lib/new-arrivals/rules"

const NEW_ARRIVALS_METHOD =
  "prosessed_orderit.orderit_app.apis.quickaccess.new_arrivals.new_arrivals_items.get_new_arrivals_products"
const UPSTREAM_PAGE_SIZE = 20
const UPSTREAM_MAX_PAGES = 10

type JsonRecord = Record<string, unknown>

const tenantUrl = (session: ServerSession, path: string): string =>
  `${session.companyUrl.replace(/\/$/, "")}${path}`

const frappeRequest = async (
  session: ServerSession,
  path: string,
  init: RequestInit
): Promise<unknown> => {
  const response = await fetch(tenantUrl(session, path), {
    ...init,
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${session.sid}`,
      ...(init.headers || {}),
    },
    cache: "no-store",
  })
  const payload = await response.json().catch(() => null)
  if (!response.ok) {
    const message =
      payload && typeof payload === "object" && typeof (payload as JsonRecord).message === "string"
        ? String((payload as JsonRecord).message)
        : "New arrivals request failed"
    throw Object.assign(new Error(message), { status: response.status })
  }
  return payload
}

const messageOf = (payload: unknown): unknown => {
  if (!payload || typeof payload !== "object") return payload
  return (payload as { message?: unknown }).message ?? payload
}

const rowsOf = (payload: unknown): JsonRecord[] => {
  const message = messageOf(payload)
  if (Array.isArray(message)) {
    return message.filter((row): row is JsonRecord => Boolean(row) && typeof row === "object")
  }
  if (!message || typeof message !== "object") return []
  const record = message as JsonRecord
  const rows = record.items ?? record.data ?? record.item_list
  return Array.isArray(rows)
    ? rows.filter((row): row is JsonRecord => Boolean(row) && typeof row === "object")
    : []
}

const hasNextPage = (payload: unknown, page: number, pageSize: number, count: number): boolean => {
  const message = messageOf(payload)
  if (message && typeof message === "object" && !Array.isArray(message)) {
    const pagination = (message as JsonRecord).pagination
    if (pagination && typeof pagination === "object") {
      const record = pagination as JsonRecord
      if (typeof record.has_next_page === "boolean") return record.has_next_page
      const totalPages = Number(record.total_pages)
      if (Number.isFinite(totalPages) && totalPages > 0) return page < totalPages
      const returnedSize = Number(record.page_size)
      if (Number.isFinite(returnedSize) && returnedSize > 0) {
        return count >= returnedSize && page < UPSTREAM_MAX_PAGES
      }
    }
  }
  return count > 0 && count >= Math.min(pageSize, 20) && page < UPSTREAM_MAX_PAGES
}

const fetchArrivalPages = async (
  session: ServerSession,
  query: NewArrivalQuery
): Promise<JsonRecord[]> => {
  const warehouse = query.warehouse || session.user.defaultWarehouse || ""
  const rows: JsonRecord[] = []

  for (let page = 1; page <= UPSTREAM_MAX_PAGES; page += 1) {
    const payload = await frappeRequest(session, `/api/method/${NEW_ARRIVALS_METHOD}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customer: session.user.customerId,
        customer_id: session.user.customerId,
        company: session.user.companyName,
        warehouse,
        page,
        page_size: UPSTREAM_PAGE_SIZE,
        search: query.search || "",
        search_term: query.search || "",
        item_group: query.item_group || undefined,
        qty: 1,
      }),
    })
    const pageRows = rowsOf(payload)
    rows.push(...pageRows)
    if (!hasNextPage(payload, page, UPSTREAM_PAGE_SIZE, pageRows.length)) break
  }

  return rows
}

export const loadCustomerNewArrivals = async (
  session: ServerSession,
  query: NewArrivalQuery
) => {
  const window = defaultNewArrivalsWindow()
  const warehouse = query.warehouse?.trim() || session.user.defaultWarehouse || ""
  const upstreamRows = await fetchArrivalPages(session, { ...query, warehouse })
  const grouped = normalizeArrivalRows(upstreamRows, window)
  const filtered = filterNewArrivals(grouped, {
    search: query.search,
    item_group: query.item_group,
  })
  const page = paginateNewArrivals(filtered, query.page || 1, query.page_size || 20)

  return {
    items: arrivalRowsForListing(page.items),
    pagination: page.pagination,
    window,
  }
}
