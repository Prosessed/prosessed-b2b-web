/**
 * Save for later is disabled for this release.
 * localStorage can drift from the ERP cart and hide or resurrect lines.
 *
 * Client-side "Saved for later" until a cart API exists.
 * Stored per-browser in localStorage (not synced across phone vs tablet devices).
 * TODO(api): replace with server-backed saved-items endpoint.
 *
 * export type SavedCartItem = {
 *   item_code: string
 *   item_name: string
 *   qty: number
 *   rate: number
 *   uom?: string
 *   warehouse?: string
 *   image?: string | string[] | null
 *   amount?: number
 * }
 *
 * const ANON_ID = "anon"
 *
 * const storageKey = (customerId: string) =>
 *   `b2b.cart.saved.${customerId.trim() || ANON_ID}`
 *
 * const normalizeCode = (code: string) => code.trim().toLowerCase()
 *
 * const parseSavedList = (raw: string | null): SavedCartItem[] => {
 *   if (!raw) return []
 *   try {
 *     const parsed = JSON.parse(raw) as unknown
 *     if (!Array.isArray(parsed)) return []
 *     return parsed.filter(
 *       (row): row is SavedCartItem =>
 *         row != null &&
 *         typeof row === "object" &&
 *         typeof (row as SavedCartItem).item_code === "string" &&
 *         Boolean((row as SavedCartItem).item_code.trim()),
 *     )
 *   } catch {
 *     return []
 *   }
 * }
 *
 * export const mergeSavedLists = (
 *   ...lists: SavedCartItem[][]
 * ): SavedCartItem[] => {
 *   const out: SavedCartItem[] = []
 *   const seen = new Set<string>()
 *   for (const list of lists) {
 *     for (const row of list) {
 *       const key = normalizeCode(row.item_code)
 *       if (!key || seen.has(key)) continue
 *       seen.add(key)
 *       out.push(row)
 *     }
 *   }
 *   return out
 * }
 *
 * export const readSavedForLater = (customerId: string): SavedCartItem[] => {
 *   if (typeof window === "undefined") return []
 *   const id = customerId.trim()
 *   try {
 *     const primary = parseSavedList(window.localStorage.getItem(storageKey(id || ANON_ID)))
 *     if (id && id !== ANON_ID) {
 *       const anon = parseSavedList(window.localStorage.getItem(storageKey(ANON_ID)))
 *       if (anon.length === 0) return primary
 *       const merged = mergeSavedLists(primary, anon)
 *       window.localStorage.setItem(storageKey(id), JSON.stringify(merged))
 *       window.localStorage.removeItem(storageKey(ANON_ID))
 *       return merged
 *     }
 *     return primary
 *   } catch {
 *     return []
 *   }
 * }
 *
 * export const writeSavedForLater = (customerId: string, items: SavedCartItem[]) => {
 *   if (typeof window === "undefined") return
 *   const id = customerId.trim() || ANON_ID
 *   window.localStorage.setItem(storageKey(id), JSON.stringify(items))
 * }
 */

export {}
