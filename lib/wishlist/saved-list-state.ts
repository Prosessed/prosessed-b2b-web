import type { SavedListItem, SavedListSnapshot } from "@/lib/api/wishlist"
import { normalizeItemCode } from "@/lib/cart/utils"

export type SavedListOverride = {
  saved: boolean
  placeholder?: SavedListItem
}

export type SavedListOverrides = Record<string, SavedListOverride>

export type SavedListView = {
  items: SavedListItem[]
  codes: Set<string>
  total: number
}

/** Apply in-progress local changes on top of the last server snapshot. */
export const deriveSavedListView = (
  snapshot: SavedListSnapshot | null,
  overrides: SavedListOverrides
): SavedListView => {
  const serverItems = snapshot?.items ?? []
  const serverCodes = new Set(serverItems.map((item) => normalizeItemCode(item.item_code)))
  const codes = new Set(serverCodes)
  const added: SavedListItem[] = []
  let delta = 0

  for (const [code, override] of Object.entries(overrides)) {
    const onServer = serverCodes.has(code)
    if (override.saved) {
      codes.add(code)
      if (onServer) continue
      delta += 1
      if (override.placeholder) added.unshift(override.placeholder)
      continue
    }
    codes.delete(code)
    if (onServer) delta -= 1
  }

  const kept = serverItems.filter((item) => codes.has(normalizeItemCode(item.item_code)))
  const items = [...added, ...kept]
  const total = Math.max(items.length, (snapshot?.totalRecords ?? 0) + delta)
  return { items, codes, total }
}
