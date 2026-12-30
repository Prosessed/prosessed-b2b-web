import { mutate as swrMutate } from "swr"
import { resetOrderitSettingsCache } from "../api/orderit-settings"

/**
 * Drop everything cached for the signed-in customer.
 * `revalidate: true` also removes SWR's in-flight markers; without it a quick
 * re-login is deduped against the previous session and loads nothing.
 */
export const clearClientCaches = async () => {
  resetOrderitSettingsCache()
  try {
    await swrMutate(() => true, undefined, { revalidate: true })
  } catch {
    /* ignore */
  }
}
