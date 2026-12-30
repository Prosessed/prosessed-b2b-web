"use client"

import useSWR from "swr"
import { fetchNewArrivals, type NewArrivalsRequest } from "@/lib/api/new-arrivals"
import { useAuth } from "@/lib/auth/context"
import { useWarehousesByCustomerBranch } from "@/lib/api/hooks"

export const useNewArrivals = (params: NewArrivalsRequest = {}) => {
  const { user } = useAuth()
  const { data: warehousesData, error: warehousesError } = useWarehousesByCustomerBranch()
  const warehouse =
    params.warehouse || user?.defaultWarehouse || warehousesData?.default_warehouse || ""
  const warehouseReady = Boolean(params.warehouse || user?.defaultWarehouse || warehousesData || warehousesError)

  const key =
    user && warehouseReady
      ? [
          "new-arrivals",
          user.customerId,
          params.page || 1,
          params.page_size || 20,
          params.search || "",
          params.item_group || "",
          warehouse,
        ]
      : null

  const result = useSWR(
    key,
    () =>
      fetchNewArrivals({
        page: params.page || 1,
        page_size: params.page_size || 20,
        search: params.search,
        item_group: params.item_group,
        warehouse,
      }),
    {
      revalidateOnFocus: false,
      keepPreviousData: true,
    }
  )

  return {
    ...result,
    isLoading: result.isLoading || Boolean(user && !warehouseReady),
  }
}
