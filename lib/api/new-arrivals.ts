import { ApiError } from "@/lib/api/client"

export type NewArrivalsPagination = {
  total_records: number
  page_size: number
  current_page: number
  total_pages: number
  has_next_page: boolean
  has_previous_page: boolean
}

export type NewArrivalsResponse = {
  items: Record<string, unknown>[]
  pagination: NewArrivalsPagination
  window: { from: string; to: string }
}

export type NewArrivalsRequest = {
  page?: number
  page_size?: number
  search?: string
  item_group?: string
  warehouse?: string
}

export const fetchNewArrivals = async (
  params: NewArrivalsRequest = {}
): Promise<NewArrivalsResponse> => {
  const response = await fetch("/api/new-arrivals", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      page: params.page || 1,
      page_size: params.page_size || 20,
      search: params.search || "",
      item_group: params.item_group || "",
      warehouse: params.warehouse || "",
    }),
  })

  const payload = (await response.json().catch(() => null)) as
    | (NewArrivalsResponse & { message?: string })
    | null

  if (!response.ok || !payload || !Array.isArray(payload.items)) {
    throw new ApiError(
      response.status || 502,
      typeof payload?.message === "string" ? payload.message : "Could not load new arrivals"
    )
  }

  return payload
}
