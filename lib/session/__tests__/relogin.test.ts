import { afterEach, describe, expect, it, vi } from "vitest"
import { mutate, preload } from "swr"
import { apiClient } from "@/lib/api/client"
import { fetchAccountStatus } from "@/lib/api/account-status"
import { fetchOrderitSettings } from "@/lib/api/orderit-settings"
import { clearClientCaches } from "@/lib/auth/clear-client-caches"

afterEach(() => vi.restoreAllMocks())

describe("BUG-36: logout clears request markers", () => {
  it("requests the same key again after the caches are cleared", async () => {
    const first = vi.fn(async () => 1)
    const second = vi.fn(async () => 2)
    await preload("bug36-key", first)
    // A mounted hook leaves a cache entry; only cached keys are cleared on logout.
    await mutate("bug36-key", 1, { revalidate: false })
    await clearClientCaches()
    await preload("bug36-key", second)
    expect(second).toHaveBeenCalledTimes(1)
  })
})

describe("N5: settings cache does not survive logout", () => {
  it("fetches settings again for the next customer", async () => {
    const request = vi
      .spyOn(apiClient, "request")
      .mockResolvedValueOnce({ message: { company: "A" } } as never)
      .mockResolvedValueOnce({ message: { company: "B" } } as never)
    expect(await fetchOrderitSettings()).toEqual({ company: "A" })
    await clearClientCaches()
    expect(await fetchOrderitSettings()).toEqual({ company: "B" })
    expect(request).toHaveBeenCalledTimes(2)
  })
})

describe("BUG-32: a soft error must not unlock a frozen account", () => {
  it("rejects instead of resolving to an empty status", async () => {
    vi.spyOn(apiClient, "request").mockResolvedValue({ message: { status: "error" } } as never)
    await expect(fetchAccountStatus({ customerId: "C1" })).rejects.toThrow()
  })
})
