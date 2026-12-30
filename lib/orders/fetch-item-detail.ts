import { apiClient } from "@/lib/api/client"

/** The same price source as the product page. */
export const fetchItemDetail = async (
  itemCode: string,
  user: { customerId: string; companyName?: string | null },
  warehouse: string
): Promise<Record<string, unknown> | null> => {
  const response = await apiClient.request<{ message?: unknown }>(
    "/api/method/prosessed_orderit.orderit.get_item_details",
    {
      method: "POST",
      body: JSON.stringify({
        item_code: itemCode,
        customer: user.customerId,
        qty: 1,
        warehouse,
        company: user.companyName,
      }),
    }
  )
  return ((response?.message ?? response) as Record<string, unknown>) || null
}
