"use client"

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react"
import { usePathname } from "next/navigation"
import { useWarehousesByCustomerBranch } from "@/lib/api/hooks"
import {
  fetchSavedList,
  isSavedListUnavailable,
  updateSavedList,
  type SavedListAction,
  type SavedListItem,
  type SavedListKind,
  type SavedListSnapshot,
} from "@/lib/api/wishlist"
import { useAuth } from "@/lib/auth/context"
import { useCartContext } from "@/lib/cart/context"
import { normalizeItemCode } from "@/lib/cart/utils"
import { deriveSavedListView, type SavedListOverrides } from "./saved-list-state"

export type SavedListStatus = "idle" | "loading" | "ready" | "error" | "unavailable"

export type SavedListState = {
  status: SavedListStatus
  items: SavedListItem[]
  total: number
  error: unknown
  has: (itemCode: string) => boolean
  update: (
    itemCode: string,
    action: SavedListAction,
    placeholder?: SavedListItem
  ) => Promise<void>
  refresh: () => Promise<void>
  /** Start loading a list that is only fetched on demand. */
  activate: () => void
}

type ListOwner = {
  key: string
  customerId: string
  warehouse: string
}

const WishlistContext = createContext<SavedListState | null>(null)
const SaveForLaterContext = createContext<SavedListState | null>(null)

const FOCUS_REFRESH_MS = 15_000
const LEGACY_SAVED_PREFIX = "b2b.cart.saved."

const clearLegacySavedItems = () => {
  try {
    const keys = Object.keys(window.localStorage).filter((key) =>
      key.startsWith(LEGACY_SAVED_PREFIX)
    )
    keys.forEach((key) => window.localStorage.removeItem(key))
  } catch {
    // Storage can be blocked; leftover entries are never read.
  }
}

const useSavedListStore = (
  kind: SavedListKind,
  owner: ListOwner | null,
  lazy: boolean
): SavedListState => {
  const [activated, setActivated] = useState(!lazy)
  const [snapshot, setSnapshot] = useState<SavedListSnapshot | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [overrides, setOverrides] = useState<SavedListOverrides>({})

  const ownerKey = owner?.key ?? ""
  const customerId = owner?.customerId ?? ""
  const warehouse = owner?.warehouse ?? ""
  const [stateOwnerKey, setStateOwnerKey] = useState(ownerKey)
  const ownerKeyRef = useRef(ownerKey)
  const pendingRef = useRef(new Set<string>())
  const versionRef = useRef(0)
  const loadIdRef = useRef(0)
  const lastLoadedRef = useRef(0)
  const overridesRef = useRef<SavedListOverrides>({})
  const queueRef = useRef(new Map<string, Promise<unknown>>())

  const writeOverrides = useCallback((next: SavedListOverrides) => {
    overridesRef.current = next
    setOverrides(next)
  }, [])

  const load = useCallback(async () => {
    if (!ownerKey) return
    const loadId = ++loadIdRef.current
    const version = versionRef.current
    const isStale = () =>
      loadId !== loadIdRef.current ||
      version !== versionRef.current ||
      ownerKeyRef.current !== ownerKey ||
      pendingRef.current.size > 0

    try {
      const next = await fetchSavedList({ kind, customerId, warehouse })
      if (isStale()) return
      lastLoadedRef.current = Date.now()
      setSnapshot(next)
      setError(null)
      writeOverrides({})
    } catch (err) {
      if (isStale()) return
      lastLoadedRef.current = Date.now()
      setError(err)
    }
  }, [kind, ownerKey, customerId, warehouse, writeOverrides])

  useEffect(() => {
    ownerKeyRef.current = ownerKey
    setStateOwnerKey(ownerKey)
    versionRef.current += 1
    pendingRef.current = new Set()
    queueRef.current = new Map()
    lastLoadedRef.current = 0
    setSnapshot(null)
    setError(null)
    writeOverrides({})
  }, [ownerKey, writeOverrides])

  useEffect(() => {
    if (!activated || !ownerKey) return
    void load()

    const handleFocus = () => {
      if (document.visibilityState !== "visible") return
      if (pendingRef.current.size > 0) return
      if (Date.now() - lastLoadedRef.current < FOCUS_REFRESH_MS) return
      void load()
    }
    window.addEventListener("focus", handleFocus)
    document.addEventListener("visibilitychange", handleFocus)
    return () => {
      loadIdRef.current += 1
      window.removeEventListener("focus", handleFocus)
      document.removeEventListener("visibilitychange", handleFocus)
    }
  }, [activated, ownerKey, load])

  const refresh = useCallback(async () => {
    if (pendingRef.current.size > 0) return
    setError(null)
    await load()
  }, [load])

  const activate = useCallback(() => setActivated(true), [])

  const update = useCallback(
    async (itemCode: string, action: SavedListAction, placeholder?: SavedListItem) => {
      const code = normalizeItemCode(itemCode)
      if (!ownerKey || !code) throw new Error("Could not update this item.")

      const previous = overridesRef.current[code]
      const override = { saved: action === "add", placeholder }
      versionRef.current += 1
      pendingRef.current.add(code)
      writeOverrides({ ...overridesRef.current, [code]: override })

      // Queue changes to the same item so a quick second click is applied in order.
      const queued = queueRef.current.get(code) ?? Promise.resolve()
      const request = queued
        .catch(() => undefined)
        .then(() => updateSavedList({ kind, customerId, itemCode: itemCode.trim(), action }))
      queueRef.current.set(code, request)

      try {
        await request
      } catch (err) {
        if (ownerKeyRef.current === ownerKey && overridesRef.current[code] === override) {
          const next = { ...overridesRef.current }
          if (previous) next[code] = previous
          else delete next[code]
          writeOverrides(next)
        }
        throw err
      } finally {
        if (ownerKeyRef.current === ownerKey && queueRef.current.get(code) === request) {
          queueRef.current.delete(code)
          versionRef.current += 1
          pendingRef.current.delete(code)
          if (pendingRef.current.size === 0) void load()
        }
      }
    },
    [kind, ownerKey, customerId, load, writeOverrides]
  )

  const isCurrentOwner = stateOwnerKey === ownerKey
  const currentSnapshot = isCurrentOwner ? snapshot : null
  const currentError = isCurrentOwner ? error : null
  const view = useMemo(
    () => deriveSavedListView(currentSnapshot, isCurrentOwner ? overrides : {}),
    [currentSnapshot, isCurrentOwner, overrides]
  )

  const status: SavedListStatus = !ownerKey
    ? "idle"
    : currentSnapshot
      ? "ready"
      : currentError
        ? isSavedListUnavailable(currentError)
          ? "unavailable"
          : "error"
        : "loading"

  return useMemo(
    () => ({
      status,
      items: view.items,
      total: view.total,
      error: currentError,
      has: (itemCode: string) => view.codes.has(normalizeItemCode(itemCode)),
      update,
      refresh,
      activate,
    }),
    [status, view, currentError, update, refresh, activate]
  )
}

export const SavedListsProvider = ({ children }: { children: ReactNode }) => {
  const { user } = useAuth()
  const pathname = usePathname()
  const { data: warehouses, isLoading: warehousesLoading } = useWarehousesByCustomerBranch()

  useEffect(() => {
    clearLegacySavedItems()
  }, [])

  const onAuthPage = pathname.startsWith("/login") || pathname.startsWith("/signup")
  const customerId = user?.customerId?.trim() ?? ""
  const warehouse = user?.defaultWarehouse || warehouses?.default_warehouse || ""
  const waitingForWarehouse = !user?.defaultWarehouse && warehousesLoading
  const companyUrl = user?.companyUrl ?? ""

  const owner = useMemo<ListOwner | null>(() => {
    if (!customerId || onAuthPage || waitingForWarehouse) return null
    return { key: `${companyUrl}|${customerId}|${warehouse}`, customerId, warehouse }
  }, [customerId, onAuthPage, waitingForWarehouse, companyUrl, warehouse])

  const wishlist = useSavedListStore("wishlist", owner, false)
  const saveForLater = useSavedListStore("save_for_later", owner, true)
  const preparing = Boolean(customerId) && !onAuthPage && waitingForWarehouse

  const wishlistValue = useMemo<SavedListState>(
    () => (preparing ? { ...wishlist, status: "loading" } : wishlist),
    [wishlist, preparing]
  )
  const { hasCartItem, subscribeToItemsAdded } = useCartContext()
  const [addedToCart, setAddedToCart] = useState<Record<string, string>>({})
  const {
    activate: activateSaveForLater,
    status: saveForLaterStatus,
    has: isSavedForLater,
    update: updateSaveForLater,
  } = saveForLater

  useEffect(() => {
    setAddedToCart({})
  }, [customerId, companyUrl])

  useEffect(
    () =>
      subscribeToItemsAdded((itemCodes) => {
        const added: Record<string, string> = {}
        for (const itemCode of itemCodes) {
          const code = normalizeItemCode(itemCode)
          if (code) added[code] = itemCode
        }
        setAddedToCart((prev) => ({ ...prev, ...added }))
        activateSaveForLater()
      }),
    [subscribeToItemsAdded, activateSaveForLater]
  )

  useEffect(() => {
    const added = Object.values(addedToCart)
    if (added.length === 0) return
    if (saveForLaterStatus === "error" || saveForLaterStatus === "unavailable") {
      setAddedToCart({})
      return
    }
    if (saveForLaterStatus !== "ready") return

    setAddedToCart({})
    for (const itemCode of added) {
      if (!isSavedForLater(itemCode) || !hasCartItem(itemCode)) continue
      updateSaveForLater(itemCode, "remove").catch((err: unknown) => {
        console.error("[Saved for later] Could not clear an item added to the cart:", err)
      })
    }
  }, [
    addedToCart,
    saveForLaterStatus,
    isSavedForLater,
    updateSaveForLater,
    hasCartItem,
  ])

  // Saving an item again cancels any pending auto-clear for it.
  const updateSaveForLaterTracked = useCallback<SavedListState["update"]>(
    (itemCode, action, placeholder) => {
      if (action === "add") {
        const code = normalizeItemCode(itemCode)
        setAddedToCart((prev) => {
          if (!prev[code]) return prev
          const next = { ...prev }
          delete next[code]
          return next
        })
      }
      return updateSaveForLater(itemCode, action, placeholder)
    },
    [updateSaveForLater]
  )

  const saveForLaterValue = useMemo<SavedListState>(
    () => ({
      ...saveForLater,
      status: preparing ? "loading" : saveForLater.status,
      update: updateSaveForLaterTracked,
    }),
    [saveForLater, preparing, updateSaveForLaterTracked]
  )

  return (
    <WishlistContext.Provider value={wishlistValue}>
      <SaveForLaterContext.Provider value={saveForLaterValue}>{children}</SaveForLaterContext.Provider>
    </WishlistContext.Provider>
  )
}

export const useSavedList = (kind: SavedListKind): SavedListState => {
  const context = useContext(kind === "wishlist" ? WishlistContext : SaveForLaterContext)
  if (!context) throw new Error("useSavedList must be used within SavedListsProvider")
  return context
}
