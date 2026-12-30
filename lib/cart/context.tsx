"use client"

import {
  createCart,
  createSalesOrderFromCart,
  getCart,
  getFullCart,
  modifyCart,
  submitCart,
  unwrapCartApiPayload,
  type CartItem,
  type GetCartResponse,
  type GetFullCartResponse,
  type CreateSalesOrderFromCartParams,
  type SubmitCartParams,
} from "@/lib/api/cart"
import { useAuth } from "@/lib/auth/context"
import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import useSWR, { useSWRConfig } from "swr"
import { findCartLineByItemCode, normalizeItemCode } from "@/lib/cart/utils"
import {
  addedQty,
  lineUpdateForSync,
  mergeCartItems,
  mergeCartResponse,
  shouldKeepLocalCart,
} from "@/lib/cart/rules"
import {
  deleteCartLines,
  isQuotationGone,
  keepUnsavedLines,
  localCartTotals,
  readServerCart,
} from "@/lib/cart/server-cart"

const localCartStorageKey = (customerId: string) => `b2b.cart.local.${customerId}`

type StoredLocalCart = {
  cart: GetFullCartResponse["cart"] | null
  touchedCodes: string[]
}

const readStoredLocalCart = (customerId: string): StoredLocalCart | null => {
  if (typeof window === "undefined") return null
  try {
    const raw = sessionStorage.getItem(localCartStorageKey(customerId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as StoredLocalCart | GetFullCartResponse["cart"]
    if (parsed && Array.isArray((parsed as StoredLocalCart).touchedCodes)) {
      const stored = parsed as StoredLocalCart
      const touchedCodes = stored.touchedCodes
        .map((code) => normalizeItemCode(code))
        .filter(Boolean)
      if (!touchedCodes.length) return null
      return { cart: stored.cart ?? null, touchedCodes }
    }
    const legacyCart = parsed as GetFullCartResponse["cart"]
    if (!legacyCart?.items?.length) return null
    return {
      cart: legacyCart,
      touchedCodes: legacyCart.items
        .map((item) => normalizeItemCode(item.item_code))
        .filter(Boolean),
    }
  } catch {
    return null
  }
}

const writeStoredLocalCart = (
  customerId: string,
  cart: GetFullCartResponse["cart"] | null,
  touchedCodes: string[]
) => {
  if (typeof window === "undefined") return
  try {
    if (!touchedCodes.length) {
      sessionStorage.removeItem(localCartStorageKey(customerId))
      return
    }
    sessionStorage.setItem(
      localCartStorageKey(customerId),
      JSON.stringify({ cart, touchedCodes } satisfies StoredLocalCart)
    )
  } catch {
    /* ignore quota */
  }
}

/** Keep server lines the shopper has not changed, and local lines they have. */
const mergeServerCartWithLocalChanges = (
  serverCart: GetFullCartResponse["cart"] | null,
  localCart: GetFullCartResponse["cart"] | null,
  touchedCodes: Set<string>
): GetFullCartResponse["cart"] | null => {
  if (!touchedCodes.size) return serverCart

  const localItems = localCart?.items || []
  const localByCode = new Map(
    localItems.map((item) => [normalizeItemCode(item.item_code), item])
  )
  const mergedItems: NonNullable<GetFullCartResponse["cart"]>["items"] = []
  const seen = new Set<string>()

  for (const item of serverCart?.items || []) {
    const code = normalizeItemCode(item.item_code)
    if (!code || seen.has(code)) continue
    seen.add(code)
    if (!touchedCodes.has(code)) {
      mergedItems.push(item)
      continue
    }
    const local = localByCode.get(code)
    if (local) mergedItems.push(local)
  }

  for (const item of localItems) {
    const code = normalizeItemCode(item.item_code)
    if (!code || seen.has(code) || !touchedCodes.has(code)) continue
    seen.add(code)
    mergedItems.push(item)
  }

  if (!mergedItems.length) return null

  const base = serverCart || localCart
  if (!base) return null
  return {
    ...base,
    name: serverCart?.name || localCart?.name || base.name,
    items: mergedItems,
    ...localCartTotals(mergedItems),
  }
}

const extractQuotation = (
  response: unknown
): GetFullCartResponse["cart"] | null => {
  const wrapped = response as {
    quotation?: GetFullCartResponse["cart"] | null
    message?: { quotation?: GetFullCartResponse["cart"] | null }
  }
  return wrapped?.quotation ?? wrapped?.message?.quotation ?? null
}

export type AddItemsOptions = {
  /** Skip listeners that react to newly added items, e.g. when undoing a removal. */
  silent?: boolean
}

type ItemsAddedListener = (itemCodes: string[]) => void

interface CartContextType {
  /** Full cart when on cart page or sidebar (get_full_cart); otherwise get_cart_v2. */
  cart: GetFullCartResponse["cart"] | null
  isLoading: boolean
  isValidating: boolean
  error: Error | null
  /** Set true on cart page and when sidebar is open so fetcher uses get_full_cart. */
  setUseFullCart: (use: boolean) => void
  addItem: (item: CartItem) => Promise<void>
  /** Batch-add many lines in one (or few) API calls — used by Buy it again. */
  addItems: (items: CartItem[], options?: AddItemsOptions) => Promise<void>
  /** Notified after items are added to the cart. Returns an unsubscribe function. */
  subscribeToItemsAdded: (listener: ItemsAddedListener) => () => void
  /** Reads the latest cart state, including changes not yet rendered. */
  hasCartItem: (itemCode: string) => boolean
  updateItem: (itemId: string, updates: Partial<CartItem>) => Promise<void>
  removeItem: (itemId: string) => Promise<void>
  /** Remove every line, including the last one, so Clear cart cannot leave a leftover SKU. */
  clearCartItems: () => Promise<void>
  updateCart: (updates: Record<string, any>) => Promise<void>
  refreshCart: () => Promise<void>
  submitQuotation: (params?: { signature_base64?: string; order_quote_logic?: SubmitCartParams["order_quote_logic"] }) => Promise<void>
  placeOrder: (
    params: Omit<CreateSalesOrderFromCartParams, "quotation_id"> & { note?: string }
  ) => Promise<void>
  clearCart: () => void
  /** Set when local changes could not be saved to the server. */
  syncError: string | null
  retrySync: () => Promise<void>
}

const CartContext = createContext<CartContextType | undefined>(undefined)

/** Empty quotations are unusable for modify_cart — treat them as no cart. */
const normalizeCart = (
  cart: GetFullCartResponse["cart"] | null | undefined
): GetFullCartResponse["cart"] | null => {
  if (!cart?.name) return null
  if (!Array.isArray(cart.items) || cart.items.length === 0) return null
  return cart
}

/** Local-only cart names must never be sent to get_cart / get_full_cart. */
const serverQuotationId = (id: string | null | undefined): string | undefined => {
  if (!id || id === "optimistic-pending" || id.startsWith("optimistic-")) return undefined
  return id
}

const localCartHasItems = (cart: GetFullCartResponse["cart"] | null | undefined) =>
  Boolean(cart?.items?.length)

/** Last-line delete often 417s; we drop the draft locally and ignore it on refetch. */
const discardedQuotesKey = (customerId: string) =>
  `b2b.cart.discarded.${customerId.trim()}`

const readDiscardedQuotes = (customerId: string): Set<string> => {
  if (typeof window === "undefined" || !customerId) return new Set()
  try {
    const raw = window.sessionStorage.getItem(discardedQuotesKey(customerId))
    if (!raw) return new Set()
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return new Set()
    return new Set(parsed.filter((id): id is string => typeof id === "string" && Boolean(id)))
  } catch {
    return new Set()
  }
}

const writeDiscardedQuotes = (customerId: string, ids: Set<string>) => {
  if (typeof window === "undefined" || !customerId) return
  try {
    window.sessionStorage.setItem(
      discardedQuotesKey(customerId),
      JSON.stringify([...ids])
    )
  } catch {
    /* ignore quota */
  }
}

/**
 * Cart state lives in refs as well as React state, so it must not outlive the
 * customer who built it. Signing out or switching account starts a new session.
 */
export function CartProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const owner = user?.customerId ?? null
  const [session, setSession] = useState({ owner, generation: 0 })
  if (session.owner !== owner) {
    setSession({
      owner,
      generation: session.owner ? session.generation + 1 : session.generation,
    })
  }

  return <CartSession key={session.generation}>{children}</CartSession>
}

function CartSession({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const [quotationId, setQuotationId] = useState<string | null>(null)
  const [useFullCart, setUseFullCartState] = useState(false)
  const [cartSyncing, setCartSyncing] = useState(false)
  const prevCartNameRef = useRef<string | null>(null)

  // `quotationId`/`data.cart` (React state) only reflect reality once a render has
  // committed. Two "Add" taps on different product cards fire independent addItem()
  // calls before either commit lands — both would see an empty cart and both call
  // createCart(), creating two separate quotations (one item silently orphaned).
  // These refs are updated synchronously at the source of truth, and every mutation
  // is funneled through `enqueue` so calls run one at a time, each reading the
  // previous call's outcome instead of a stale closure.
  const quotationIdRef = useRef<string | null>(null)
  const cartRef = useRef<GetFullCartResponse["cart"] | null>(null)
  const mutationQueueRef = useRef<Promise<void>>(Promise.resolve())
  /** While > 0, SWR cart fetcher must not hit the network (avoids 417 vs modify). */
  const mutationDepthRef = useRef(0)
  const discardedQuotesRef = useRef<Set<string>>(new Set())
  const discardedCustomerRef = useRef<string | null>(null)
  const useFullCartRef = useRef(useFullCart)
  useFullCartRef.current = useFullCart
  /** Local add/qty/remove while browsing. Server write waits until cart is opened. */
  const cartDirtyRef = useRef(false)
  const touchedCodesRef = useRef<Set<string>>(new Set())
  const cartSyncInFlightRef = useRef<Promise<void> | null>(null)
  /** Blocks cart GETs while the cart page is saving local adds. */
  const cartReadLockRef = useRef(0)
  /** Full cart was just loaded for this cart visit — skip a second get_full_cart. */
  const cartFullCacheFreshRef = useRef(false)
  const cartFullFetchRef = useRef<Promise<GetFullCartResponse["cart"] | null> | null>(null)
  const [syncError, setSyncError] = useState<string | null>(null)
  const syncFailedRef = useRef(false)
  const lastWriteAtRef = useRef(0)
  /** A refresh was asked for and has not run yet, even if its timer was cancelled. */
  const revalidatePendingRef = useRef(false)
  const scheduleRevalidateRef = useRef<() => void>(() => undefined)

  // Load discarded draft ids before the first cart fetch. An effect is too late:
  // get_cart can return the leftover last line and paint it before the effect runs.
  if (typeof window !== "undefined") {
    const customerId = user?.customerId ?? null
    if (customerId && discardedCustomerRef.current !== customerId) {
      discardedCustomerRef.current = customerId
      discardedQuotesRef.current = readDiscardedQuotes(customerId)
    } else if (!customerId && discardedCustomerRef.current) {
      discardedCustomerRef.current = null
      discardedQuotesRef.current = new Set()
    }
  }

  useEffect(() => {
    discardedQuotesRef.current = user?.customerId
      ? readDiscardedQuotes(user.customerId)
      : new Set()
    discardedCustomerRef.current = user?.customerId ?? null
  }, [user?.customerId])

  const revalidateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const coalesceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingAddsRef = useRef<{
    items: CartItem[]
    waiters: Array<{
      resolve: () => void
      reject: (err: unknown) => void
    }>
  } | null>(null)

  const setQuotationIdSynced = useCallback((id: string | null) => {
    quotationIdRef.current = id
    setQuotationId(id)
  }, [])

  const enqueue = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    const runTask = async () => {
      if (revalidateTimerRef.current) {
        clearTimeout(revalidateTimerRef.current)
        revalidateTimerRef.current = null
      }
      mutationDepthRef.current += 1
      try {
        return await task()
      } finally {
        mutationDepthRef.current = Math.max(0, mutationDepthRef.current - 1)
        lastWriteAtRef.current = Date.now()
        if (revalidatePendingRef.current && !revalidateTimerRef.current) {
          scheduleRevalidateRef.current()
        }
      }
    }
    const run = mutationQueueRef.current.then(runTask, runTask)
    mutationQueueRef.current = run.then(
      () => undefined,
      () => undefined
    )
    return run
  }, [])

  const { mutate: globalMutate } = useSWRConfig()

  const clearCartDirty = useCallback(() => {
    cartDirtyRef.current = false
    touchedCodesRef.current = new Set()
    if (user?.customerId) writeStoredLocalCart(user.customerId, null, [])
    syncFailedRef.current = false
    setSyncError(null)
  }, [user?.customerId])

  const readCart = useCallback(async (qId: string | undefined, full: boolean) => {
    if (!user) return { cart: null as GetFullCartResponse["cart"] | null, gone: false }
    return readServerCart<NonNullable<GetFullCartResponse["cart"]>>(async (id) => {
      const response = (full
        ? await getFullCart(id, user.customerId, user)
        : await getCart(id, user.customerId, user)) as unknown as {
        cart?: GetFullCartResponse["cart"]
        message?: { cart?: GetFullCartResponse["cart"] }
      }
      const cartData = response?.message?.cart ?? response?.cart ?? null
      const payload = unwrapCartApiPayload(response)
      // An error reply is not proof that the cart is empty.
      if (!cartData && payload.status === "error") {
        throw new Error(String(payload.message || "Could not load the cart."))
      }
      return normalizeCart(cartData)
    }, qId)
  }, [user])

  /** The quotation was ordered or emptied elsewhere. Only unsaved changes survive. */
  const dropDeadQuotation = useCallback(() => {
    prevCartNameRef.current = null
    setQuotationIdSynced(null)
    cartFullCacheFreshRef.current = false
    const kept = cartDirtyRef.current
      ? keepUnsavedLines(cartRef.current, touchedCodesRef.current)
      : null
    cartRef.current = kept
    if (kept) {
      touchedCodesRef.current = new Set(kept.items.map((l) => normalizeItemCode(l.item_code)))
      if (user?.customerId) {
        writeStoredLocalCart(user.customerId, kept, [...touchedCodesRef.current])
      }
    } else {
      clearCartDirty()
    }
    void globalMutate(
      (key) => Array.isArray(key) && key[0] === "cart" && key[1] === user?.customerId,
      { cart: kept },
      { revalidate: false }
    )
  }, [user, setQuotationIdSynced, clearCartDirty, globalMutate])

  /** The server has no cart. Drop an old local copy, e.g. emptied in another tab. */
  const emptyServerReply = () => {
    const keep = shouldKeepLocalCart({
      serverHasCart: false,
      localHasItems: localCartHasItems(cartRef.current),
      dirty: cartDirtyRef.current,
      msSinceWrite: Date.now() - lastWriteAtRef.current,
      ok: true,
    })
    if (keep) return { cart: cartRef.current }
    if (cartRef.current) {
      cartRef.current = null
      prevCartNameRef.current = null
      setQuotationIdSynced(null)
      void globalMutate(
        (key) => Array.isArray(key) && key[0] === "cart" && key[1] === user?.customerId,
        { cart: null },
        { revalidate: false }
      )
    }
    return { cart: null }
  }

  const { data, error, isLoading, isValidating, mutate } = useSWR<{
    cart: GetFullCartResponse["cart"] | null
  }>(
    user ? ["cart", user.customerId, quotationId, useFullCart] : null,
    async () => {
      if (!user) return { cart: null }

      // Mutations (esp. last-line delete) 417 when get_full_cart runs in parallel.
      if (mutationDepthRef.current > 0 || cartReadLockRef.current > 0) {
        return { cart: cartRef.current }
      }
      if (useFullCart && cartFullCacheFreshRef.current) {
        return { cart: cartRef.current }
      }

      const requestQuotationId = serverQuotationId(quotationId)

      try {
        if (useFullCart) {
          if (!cartFullFetchRef.current) {
            cartFullFetchRef.current = readCart(requestQuotationId, true)
              .then(({ cart, gone }) => {
                if (gone) dropDeadQuotation()
                return cart
              })
              .finally(() => {
                cartFullFetchRef.current = null
              })
          }
          const normalized = await cartFullFetchRef.current
          if (normalized?.name && discardedQuotesRef.current.has(normalized.name)) {
            cartFullCacheFreshRef.current = true
            return { cart: null }
          }
          cartFullCacheFreshRef.current = true
          if (!cartDirtyRef.current) {
            if (!normalized) return emptyServerReply()
            return { cart: normalized }
          }
          return {
            cart: mergeServerCartWithLocalChanges(
              normalized,
              cartRef.current,
              touchedCodesRef.current
            ),
          }
        }

        const { cart: normalized, gone } = await readCart(requestQuotationId, false)
        if (gone) dropDeadQuotation()
        if (normalized?.name && discardedQuotesRef.current.has(normalized.name)) {
          return { cart: null }
        }
        if (!cartDirtyRef.current) {
          if (!normalized) return emptyServerReply()
          return { cart: normalized }
        }
        return {
          cart: mergeServerCartWithLocalChanges(
            normalized,
            cartRef.current,
            touchedCodesRef.current
          ),
        }
      } catch (err) {
        console.error("[Cart Context] Failed to fetch cart:", err)
        // Keep whatever we already have (optimistic / just-created) — never wipe
        // a good cart because get_full_cart 417'd after create.
        return { cart: cartRef.current }
      }
    },
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      dedupingInterval: 2000,
      keepPreviousData: true,
    }
  )

  // Sync quotationId from fetched cart when we get a definite cart name.
  // Never set quotationId to null here (handled by clearCart/submitQuotation)
  // to avoid a loop: key includes quotationId, so setting null refetches and can
  // briefly yield no cart, which would set null again.
  // Never re-bind a soft-discarded draft (Save for later last-line).
  useEffect(() => {
    const cartName = data?.cart?.name ?? null
    if (!serverQuotationId(cartName) || discardedQuotesRef.current.has(cartName || "")) return
    if (cartName !== prevCartNameRef.current) {
      prevCartNameRef.current = cartName
      setQuotationIdSynced(cartName)
    } else {
      prevCartNameRef.current = cartName
    }
  }, [data?.cart?.name, setQuotationIdSynced])

  // Keep cartRef current for fetches outside our mutate() calls.
  // Do not overwrite a non-empty cartRef with null from a transient SWR miss
  // (common right after createCart when the key flips).
  // After Save-for-later soft-discard, data.cart is explicitly null — always
  // clear cartRef so keepPreviousData cannot resurrect the discarded draft.
  useEffect(() => {
    if (data?.cart) {
      if (discardedQuotesRef.current.has(data.cart.name || "")) {
        cartRef.current = null
        return
      }
      // Local qty/remove is newer than a cache entry that has not caught up yet.
      if (cartDirtyRef.current) return
      cartRef.current = data.cart
      return
    }
    if (data && data.cart === null) {
      // A null fetch must not erase items that are still waiting to be saved.
      if (cartDirtyRef.current || localCartHasItems(cartRef.current)) return
      cartRef.current = null
    }
  }, [data, user?.customerId])

  useEffect(() => {
    return () => {
      if (revalidateTimerRef.current) clearTimeout(revalidateTimerRef.current)
      if (coalesceTimerRef.current) clearTimeout(coalesceTimerRef.current)
    }
  }, [])

  /**
   * After place-order / submit-quote / clear, SWR may still hold older cart keys
   * (different quotationId × useFullCart). Null only the active key, then flip
   * quotationId to null, and the UI rebinds to a stale cached cart until refresh.
   * Wipe every cart cache entry for this customer, then revalidate the empty key.
   */
  const resetCartCaches = useCallback(async () => {
    const customerId = user?.customerId
    prevCartNameRef.current = null
    setQuotationIdSynced(null)
    cartRef.current = null

    if (!customerId) {
      await mutate({ cart: null }, false)
      return
    }

    await globalMutate(
      (key) =>
        Array.isArray(key) &&
        key[0] === "cart" &&
        key[1] === customerId,
      { cart: null },
      { revalidate: false }
    )

    await globalMutate(
      ["cart", customerId, null, useFullCart],
      async () => {
        try {
          if (useFullCart) {
            const res = (await getFullCart(undefined, customerId, user)) as GetFullCartResponse & {
              message?: { cart?: GetFullCartResponse["cart"] }
            }
            const normalized = normalizeCart(res?.message?.cart ?? res?.cart ?? null)
            if (normalized?.name && discardedQuotesRef.current.has(normalized.name)) {
              return { cart: null }
            }
            return { cart: normalized }
          }
          const res = (await getCart(undefined, customerId, user)) as GetCartResponse & {
            message?: { cart?: GetCartResponse["cart"] }
          }
          const normalized = normalizeCart(
            (res?.message?.cart ?? res?.cart ?? null) as GetFullCartResponse["cart"] | null
          )
          if (normalized?.name && discardedQuotesRef.current.has(normalized.name)) {
            return { cart: null }
          }
          return { cart: normalized }
        } catch (err) {
          console.error("[Cart Context] Post-reset cart fetch failed:", err)
          return { cart: null }
        }
      },
      { revalidate: false }
    )
  }, [user, useFullCart, globalMutate, mutate, setQuotationIdSynced])

  const markCartDirty = useCallback(
    (itemCodes: string[]) => {
      cartDirtyRef.current = true
      for (const itemCode of itemCodes) {
        const code = normalizeItemCode(itemCode)
        if (code) touchedCodesRef.current.add(code)
      }
      if (user?.customerId) {
        writeStoredLocalCart(user.customerId, cartRef.current, [
          ...touchedCodesRef.current,
        ])
      }
    },
    [user?.customerId]
  )


  const fetchCartSnapshot = useCallback(
    async (qId: string | null | undefined, full: boolean) => {
      if (!user) return { cart: null as GetFullCartResponse["cart"] | null }
      const dropDiscarded = (
        cart: GetFullCartResponse["cart"] | null
      ): GetFullCartResponse["cart"] | null => {
        if (cart?.name && discardedQuotesRef.current.has(cart.name)) return null
        return cart
      }
      try {
        const { cart, gone } = await readCart(serverQuotationId(qId), full)
        if (gone) dropDeadQuotation()
        return { cart: dropDiscarded(cart) }
      } catch (err) {
        console.error("[Cart Context] Cart fetch failed:", err)
        return { cart: dropDiscarded(cartRef.current) }
      }
    },
    [user, readCart, dropDeadQuotation]
  )

  /**
   * Write a cart snapshot into BOTH useFullCart caches (summary + full keys).
   * Surfaces swap that flag; keeping siblings in sync avoids empty/full mismatch.
   */
  const applyCartCaches = useCallback(
    async (cart: GetFullCartResponse["cart"] | null, qIdOverride?: string | null) => {
      if (!user) return
      const safeCart =
        cart?.name && discardedQuotesRef.current.has(cart.name) ? null : cart
      const qId =
        qIdOverride !== undefined
          ? qIdOverride
          : safeCart?.name ?? quotationIdRef.current ?? null
      cartRef.current = safeCart
      cart = safeCart
      // The products page reads ["cart", customer, quotationId, false]. A local
      // qty change can be stored under a different id (optimistic-pending or the
      // quotation name), so publish the same snapshot to every key the UI may read.
      const cacheIds = Array.from(
        new Set<string | null>([
          qId ?? null,
          quotationIdRef.current,
          safeCart?.name ?? null,
          null,
        ])
      )
      await Promise.all(
        cacheIds.flatMap((id) => [
          globalMutate(
            ["cart", user.customerId, id, false],
            { cart },
            { revalidate: false }
          ),
          globalMutate(
            ["cart", user.customerId, id, true],
            { cart },
            { revalidate: false }
          ),
        ])
      )
    },
    [user, globalMutate]
  )

  const reconcileReclaimedDraftRef = useRef<
    ((quotationIdValue: string, requested: CartItem[]) => Promise<void>) | null
  >(null)

  const flushLocalCartToServer = useCallback(async () => {
    if (!user || !cartDirtyRef.current) return

    if (!localCartHasItems(cartRef.current) && user.customerId) {
      const stored = readStoredLocalCart(user.customerId)
      if (stored?.cart?.items?.length) {
        cartRef.current = stored.cart
        for (const code of stored.touchedCodes) touchedCodesRef.current.add(code)
      }
    }

    const touchedCodes = new Set(touchedCodesRef.current)
    const localItems: CartItem[] = (cartRef.current?.items || []).map((item) => ({
      item_code: item.item_code,
      qty: item.qty || 1,
      rate: item.rate || 0,
      warehouse: item.warehouse || user.defaultWarehouse || "",
      uom: item.uom || "Units",
      ...(item.custom_quotation_item_details
        ? { custom_quotation_item_details: item.custom_quotation_item_details }
        : {}),
      ...((item as { client_rate?: boolean }).client_rate ? { client_rate: true } : {}),
    }))
    const localByCode = new Map(
      localItems.map((item) => [normalizeItemCode(item.item_code), item])
    )

    const knownQuotationId =
      quotationIdRef.current &&
      quotationIdRef.current !== "optimistic-pending" &&
      !discardedQuotesRef.current.has(quotationIdRef.current)
        ? quotationIdRef.current
        : cartRef.current?.name &&
            cartRef.current.name !== "optimistic-pending" &&
            !discardedQuotesRef.current.has(cartRef.current.name)
          ? cartRef.current.name
          : null

    const localHasServerLines = (cartRef.current?.items || []).some(
      (line) => line.name && !String(line.name).startsWith("optimistic-")
    )
    const removedTouchedLine = [...touchedCodes].some((code) => !localByCode.has(code))
    // Local copies of server lines already hold the edited qty, so compare
    // those against the server before deciding what to update.
    const editedServerLine = (cartRef.current?.items || []).some(
      (line) =>
        line.name &&
        !String(line.name).startsWith("optimistic-") &&
        touchedCodes.has(normalizeItemCode(line.item_code))
    )
    // After a failed sync some lines may already be saved, so compare with the server.
    const canReconcileFromLocal =
      !syncFailedRef.current &&
      Boolean(knownQuotationId) &&
      localHasServerLines &&
      !removedTouchedLine &&
      !editedServerLine

    let quotationId = knownQuotationId
    let serverItems = cartRef.current?.items || []

    if (!canReconcileFromLocal) {
      const serverResponse = (await getCart(
        serverQuotationId(knownQuotationId),
        user.customerId,
        user
      )) as GetCartResponse & { message?: { cart?: GetCartResponse["cart"] } }
      const serverCart = normalizeCart(
        (serverResponse?.message?.cart ?? serverResponse?.cart ?? null) as GetFullCartResponse["cart"] | null
      )
      const serverName = serverCart?.name
      quotationId =
        serverName &&
        serverName !== "optimistic-pending" &&
        !discardedQuotesRef.current.has(serverName)
          ? serverName
          : knownQuotationId
      serverItems = serverCart?.items || []
    }

    if (quotationId) {
      quotationIdRef.current = quotationId
      setQuotationIdSynced(quotationId)
    }

    if (!quotationId) {
      const itemsToCreate = localItems.filter((item) =>
        touchedCodes.has(normalizeItemCode(item.item_code))
      )
      if (!itemsToCreate.length) {
        cartRef.current = null
        await applyCartCaches(null, null)
        cartFullCacheFreshRef.current = true
        clearCartDirty()
        return
      }
      const response = await createCart(
        { items: itemsToCreate.map(({ client_rate: _flag, ...item }) => item) },
        user
      )
      const wrapped = response as typeof response & {
        message?: { quotation_id?: { name?: string } }
        quotation_id?: { name?: string }
      }
      quotationId =
        response.quotation_id?.name ?? wrapped.message?.quotation_id?.name ?? null
      if (!quotationId) throw new Error("Could not save cart.")
      // ERP can hand back a draft we discarded. Reclaim it, or every later
      // add stays hidden behind the discarded-draft filter.
      if (discardedQuotesRef.current.has(quotationId)) {
        discardedQuotesRef.current.delete(quotationId)
        if (user.customerId) writeDiscardedQuotes(user.customerId, discardedQuotesRef.current)
        setQuotationIdSynced(quotationId)
        await reconcileReclaimedDraftRef.current?.(quotationId, itemsToCreate)
        quotationId = quotationIdRef.current || quotationId
      }
      quotationIdRef.current = quotationId
      setQuotationIdSynced(quotationId)
    } else {
      const removedLines = serverItems.filter((line) => {
        const code = normalizeItemCode(line.item_code)
        if (!code || !touchedCodes.has(code) || localByCode.has(code)) return false
        return Boolean(line.name) && !String(line.name).startsWith("optimistic-")
      })
      const deleteLine = (itemId: string) =>
        modifyCart({ quotation_id: quotationId!, delete_item: { item_id: itemId } }, user)

      // Deleting the last line often 417s, so ignore the draft instead of
      // leaving the cart dirty and failing on every later sync.
      if (!localItems.length && removedLines.length === serverItems.length) {
        discardedQuotesRef.current.add(quotationId)
        writeDiscardedQuotes(user.customerId, discardedQuotesRef.current)
        for (const line of removedLines) {
          try {
            await deleteLine(line.name)
          } catch (err) {
            console.warn("[Cart Context] Delete failed; draft stays ignored:", err)
          }
        }
        prevCartNameRef.current = null
        setQuotationIdSynced(null)
        clearCartDirty()
        await applyCartCaches(null, null)
        cartFullCacheFreshRef.current = true
        return
      }

      const toAdd: CartItem[] = []
      for (const item of localItems) {
        const code = normalizeItemCode(item.item_code)
        if (!code || !touchedCodes.has(code)) continue
        const existing = findCartLineByItemCode(serverItems, item.item_code)
        if (existing?.name && !String(existing.name).startsWith("optimistic-")) {
          const update = lineUpdateForSync(existing, item)
          if (update) {
            await modifyCart(
              {
                quotation_id: quotationId,
                update_item: { item_id: existing.name, ...update },
              },
              user
            )
          }
        } else {
          const { client_rate: _flag, ...newLine } = item
          toAdd.push(newLine)
        }
      }

      if (toAdd.length) {
        await modifyCart(
          toAdd.length === 1
            ? { quotation_id: quotationId, add_item: toAdd[0] }
            : { quotation_id: quotationId, add_items: toAdd },
          user
        )
      }

      for (const line of removedLines) await deleteLine(line.name)
    }

    const snapshot = await fetchCartSnapshot(quotationId, true)
    if (snapshot.cart?.items?.length) {
      await applyCartCaches(snapshot.cart, quotationId)
      cartFullCacheFreshRef.current = true
      clearCartDirty()
      return
    }

    // Server cart came back empty even though local adds were saved or still pending.
    // Keep showing the local lines instead of painting “Your cart is empty”.
    if (localItems.length && cartRef.current?.items?.length) {
      await applyCartCaches(
        { ...cartRef.current, name: quotationId || cartRef.current.name },
        quotationId
      )
      cartFullCacheFreshRef.current = true
      return
    }

    await applyCartCaches(null, quotationId)
    cartFullCacheFreshRef.current = true
    clearCartDirty()
  }, [
    user,
    fetchCartSnapshot,
    applyCartCaches,
    clearCartDirty,
    setQuotationIdSynced,
  ])

  const saveLocalCart = async () => {
    try {
      await flushLocalCartToServer()
    } catch (err) {
      if (!isQuotationGone(err)) throw err
      dropDeadQuotation()
      await flushLocalCartToServer()
    }
  }
  const saveLocalCartRef = useRef(saveLocalCart)
  saveLocalCartRef.current = saveLocalCart

  const syncLocalCartIfDirty = useCallback(async () => {
    if (!cartDirtyRef.current) return
    if (cartSyncInFlightRef.current) {
      await cartSyncInFlightRef.current
      return
    }

    cartReadLockRef.current += 1
    cartFullCacheFreshRef.current = false
    setCartSyncing(true)
    const run = enqueue(async () => {
      try {
        await saveLocalCartRef.current()
        syncFailedRef.current = false
        setSyncError(null)
      } catch (err) {
        console.error("[Cart Context] Failed to sync local cart:", err)
        syncFailedRef.current = true
        setSyncError(err instanceof Error && err.message ? err.message : "Could not save your cart.")
        throw err
      }
    }).finally(() => {
      cartReadLockRef.current = Math.max(0, cartReadLockRef.current - 1)
      cartSyncInFlightRef.current = null
      setCartSyncing(false)
    })
    cartSyncInFlightRef.current = run
    await run
  }, [enqueue])

  const setUseFullCart = useCallback(
    (use: boolean) => {
      setUseFullCartState(use)
      useFullCartRef.current = use
      if (!use) cartFullCacheFreshRef.current = false
      if (use) void syncLocalCartIfDirty().catch(() => undefined)
    },
    [syncLocalCartIfDirty]
  )

  const refreshCart = useCallback(async () => {
    if (useFullCartRef.current && (cartDirtyRef.current || cartSyncInFlightRef.current)) {
      try {
        await syncLocalCartIfDirty()
      } catch {
        /* Cart page still reloads whatever the server has. */
      }
      if (cartFullCacheFreshRef.current) return
    }
    await mutate()
  }, [mutate, syncLocalCartIfDirty])

  useEffect(() => {
    if (!user?.customerId || cartDirtyRef.current) return
    const stored = readStoredLocalCart(user.customerId)
    if (!stored?.touchedCodes.length) return
    cartRef.current = stored.cart
    cartDirtyRef.current = true
    touchedCodesRef.current = new Set(stored.touchedCodes)
    void applyCartCaches(stored.cart, stored.cart?.name)
    // The cart page's effects run first, so it may already be waiting for a sync.
    if (useFullCartRef.current) void syncLocalCartIfDirty().catch(() => undefined)
  }, [user?.customerId, applyCartCaches, syncLocalCartIfDirty])

  /**
   * One cart fetch only (no parallel sibling). Dual fetches after every add
   * were slow and triggered Frappe 417 (Expectation Failed) under burst taps.
   */
  const revalidateAfterModify = useCallback(async () => {
    if (!user) return
    // A clear/remove may still be in flight. Fetching now can revive the last line.
    if (mutationDepthRef.current > 0) {
      if (revalidateTimerRef.current) clearTimeout(revalidateTimerRef.current)
      revalidateTimerRef.current = setTimeout(() => {
        revalidateTimerRef.current = null
        void revalidateAfterModify()
      }, 400)
      return
    }
    revalidatePendingRef.current = false
    const qId = quotationIdRef.current || cartRef.current?.name || null
    if (qId && discardedQuotesRef.current.has(qId)) {
      await applyCartCaches(null, null)
      return
    }
    if (cartDirtyRef.current) return
    const primary = await fetchCartSnapshot(qId, useFullCartRef.current)
    // A local add made while this fetch ran must survive until the cart syncs.
    if (cartDirtyRef.current) return
    if (
      primary.cart?.name &&
      discardedQuotesRef.current.has(primary.cart.name)
    ) {
      await applyCartCaches(null, null)
      return
    }
    await applyCartCaches(primary.cart ?? null, qId)
  }, [user, fetchCartSnapshot, applyCartCaches])

  /** Soft refresh after a burst of mutations — never stack parallel cart GETs. */
  const scheduleRevalidate = useCallback(() => {
    revalidatePendingRef.current = true
    if (revalidateTimerRef.current) clearTimeout(revalidateTimerRef.current)
    revalidateTimerRef.current = setTimeout(() => {
      revalidateTimerRef.current = null
      void revalidateAfterModify()
    }, 400)
  }, [revalidateAfterModify])
  scheduleRevalidateRef.current = scheduleRevalidate

  /**
   * Prefer modify_cart quotation; otherwise one light get_cart_v2 for line ids.
   * Full-cart refresh (cart page) is debounced so rapid adds don't 417.
   */
  const applyModifyResponseOrRevalidate = useCallback(
    async (response: unknown) => {
      const normalized = normalizeCart(extractQuotation(response))
      if (normalized) {
        if (
          normalized.name &&
          discardedQuotesRef.current.has(normalized.name)
        ) {
          await applyCartCaches(null, null)
          return
        }
        if (normalized.name) setQuotationIdSynced(normalized.name)
        await applyCartCaches(mergeCartResponse(cartRef.current, normalized))
        if (useFullCartRef.current) scheduleRevalidate()
        return
      }

      if (!user) {
        scheduleRevalidate()
        return
      }

      const qId = quotationIdRef.current || cartRef.current?.name || null
      // Always use the lighter summary endpoint for post-mutate sync.
      const summary = await fetchCartSnapshot(qId, false)
      await applyCartCaches(
        summary.cart ? mergeCartResponse(cartRef.current, summary.cart) : null,
        qId
      )
      if (useFullCartRef.current) scheduleRevalidate()
    },
    [
      applyCartCaches,
      fetchCartSnapshot,
      scheduleRevalidate,
      setQuotationIdSynced,
      user,
    ]
  )

  /** Drop a locally empty quotation so the next Add creates a fresh cart. */
  const clearEmptyQuotationState = useCallback(async () => {
    if (revalidateTimerRef.current) {
      clearTimeout(revalidateTimerRef.current)
      revalidateTimerRef.current = null
    }
    const customerId = user?.customerId
    const staleId = quotationIdRef.current
    prevCartNameRef.current = null
    setQuotationIdSynced(null)
    cartRef.current = null

    if (!customerId) {
      await mutate({ cart: null }, false)
      return
    }

    await globalMutate(
      (key) =>
        Array.isArray(key) &&
        key[0] === "cart" &&
        key[1] === customerId &&
        (key[2] === staleId || key[2] == null),
      { cart: null },
      { revalidate: false }
    )
  }, [user?.customerId, globalMutate, mutate, setQuotationIdSynced])

  /** Apply optimistic lines immediately so the UI feels instant (cartRef sync). */
  const applyOptimisticAdds = useCallback(
    (items: CartItem[]) => {
      if (!user || !items.length) return
      const isDiscarded = (id: string | null | undefined) =>
        Boolean(id && discardedQuotesRef.current.has(id))
      const prev = isDiscarded(cartRef.current?.name) ? null : cartRef.current
      const activeId = isDiscarded(quotationIdRef.current) ? null : quotationIdRef.current
      const qId = activeId || prev?.name || (prev ? null : "optimistic-pending")

      // Empty cart (e.g. Move to cart after Save for later) still needs a shell
      // so the page does not stay on “Your cart is empty” during createCart.
      const baseCart =
        prev && Array.isArray(prev.items)
          ? prev
          : ({
              name: typeof qId === "string" ? qId : "optimistic-pending",
              party_name: user.customerId,
              company: user.companyName,
              workflow_state: "Draft",
              items: [],
              total: 0,
              grand_total: 0,
              total_taxes_and_charges: 0,
            } as NonNullable<GetFullCartResponse["cart"]>)

      let nextItems = [...(baseCart.items || [])]
      for (const item of items) {
        const existing = findCartLineByItemCode(nextItems, item.item_code)
        if (existing) {
          nextItems = nextItems.map((it) =>
            normalizeItemCode(it.item_code) === normalizeItemCode(item.item_code)
              ? {
                  ...it,
                  qty: addedQty(it, item),
                  rate: item.rate,
                  amount: addedQty(it, item) * item.rate,
                  uom: item.uom || it.uom,
                  warehouse: item.warehouse || it.warehouse,
                  custom_quotation_item_details:
                    item.custom_quotation_item_details || it.custom_quotation_item_details,
                }
              : it
          )
        } else {
          nextItems.push({
            name: `optimistic-${item.item_code}`,
            item_code: item.item_code,
            item_name: item.item_code,
            qty: item.qty,
            rate: item.rate,
            amount: item.qty * item.rate,
            warehouse: item.warehouse,
            uom: item.uom || "Units",
            discount_percentage: 0,
            discount_amount: 0,
            item_group: "",
            price_list_rate: item.rate,
            custom_quotation_item_details: item.custom_quotation_item_details,
          })
        }
      }
      const nextCart = {
        ...baseCart,
        name: baseCart.name || "optimistic-pending",
        items: nextItems,
        ...localCartTotals(nextItems),
      }
      cartRef.current = nextCart
      const cacheIds = Array.from(
        new Set(
          [quotationIdRef.current, prev?.name, nextCart.name, null].filter(
            (id) => id !== undefined
          ) as Array<string | null>
        )
      )
      void Promise.all(
        cacheIds.flatMap((id) => [
          globalMutate(
            ["cart", user.customerId, id, false],
            { cart: nextCart },
            { revalidate: false }
          ),
          globalMutate(
            ["cart", user.customerId, id, true],
            { cart: nextCart },
            { revalidate: false }
          ),
        ])
      )
    },
    [user, globalMutate]
  )

  /**
   * ERP often reuses the soft-discarded open draft. That draft still holds the
   * last cleared line, so strip anything that is not in this add request.
   */
  const reconcileReclaimedDraft = useCallback(
    async (quotationIdValue: string, requested: CartItem[]) => {
      if (!user) return

      const wanted = new Map<string, CartItem>()
      for (const item of requested) {
        const key = normalizeItemCode(item.item_code)
        if (!key) continue
        const prev = wanted.get(key)
        wanted.set(
          key,
          prev ? { ...item, qty: (prev.qty || 0) + (item.qty || 0) } : { ...item }
        )
      }

      const applyFresh = async () => {
        const fresh = await fetchCartSnapshot(
          quotationIdValue,
          useFullCartRef.current
        )
        if (fresh.cart?.items?.length) {
          await applyCartCaches(fresh.cart, quotationIdValue)
        }
      }

      try {
        const snapshot = await fetchCartSnapshot(quotationIdValue, false)
        const lines = snapshot.cart?.items ?? []

        for (const line of lines) {
          if (String(line.name).startsWith("optimistic-")) continue
          const key = normalizeItemCode(line.item_code)
          const want = key ? wanted.get(key) : undefined
          if (!want) {
            await modifyCart(
              {
                quotation_id: quotationIdValue,
                delete_item: { item_id: line.name },
              },
              user
            )
            continue
          }

          const nextQty = want.qty || 1
          if (
            (line.qty || 0) !== nextQty ||
            (want.uom && line.uom && line.uom !== want.uom)
          ) {
            await modifyCart(
              {
                quotation_id: quotationIdValue,
                update_item: {
                  item_id: line.name,
                  qty: nextQty,
                  rate: want.rate,
                  uom: want.uom,
                  warehouse: want.warehouse,
                },
              },
              user
            )
          }
          wanted.delete(key)
        }

        const missing = Array.from(wanted.values())
        if (missing.length === 1) {
          await modifyCart(
            { quotation_id: quotationIdValue, add_item: missing[0] },
            user
          )
        } else if (missing.length > 1) {
          await modifyCart(
            { quotation_id: quotationIdValue, add_items: missing },
            user
          )
        }

        await applyFresh()
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err ?? "")
        if (!/not found|does not exist|invalid quotation/i.test(msg)) {
          throw err
        }
        const response = await createCart({ items: requested }, user)
        const wrapped = response as typeof response & {
          message?: { quotation_id?: { name?: string } }
        }
        const created =
          response.quotation_id?.name ?? wrapped.message?.quotation_id?.name
        if (!created) throw err
        if (user.customerId && discardedQuotesRef.current.has(created)) {
          discardedQuotesRef.current.delete(created)
          writeDiscardedQuotes(user.customerId, discardedQuotesRef.current)
        }
        setQuotationIdSynced(created)
        const fresh = await fetchCartSnapshot(created, useFullCartRef.current)
        if (fresh.cart?.items?.length) {
          await applyCartCaches(fresh.cart, created)
        }
      }
    },
    [user, fetchCartSnapshot, applyCartCaches, setQuotationIdSynced]
  )
  reconcileReclaimedDraftRef.current = reconcileReclaimedDraft

  /**
   * Core add path (runs inside enqueue). Batches many SKUs into createCart /
   * add_items so rapid taps become one API call instead of a 417 storm.
   */
  const executeAddItems = useCallback(
    async (rawItems: CartItem[]) => {
      if (!user) throw new Error("User not authenticated")
      const validatedItems = mergeCartItems(
        rawItems.map((item) => {
          if (!item.rate || item.rate <= 0) {
            throw new Error(
              `Invalid rate for item ${item.item_code}. Rate must be greater than 0.`
            )
          }
          return {
            ...item,
            qty: item.qty || 1,
            uom: item.uom || "Units",
            warehouse: item.warehouse || user.defaultWarehouse,
          }
        })
      )
      if (!validatedItems.length) return

      let currentQuotationId =
        quotationIdRef.current || cartRef.current?.name || null
      // Optimistic shell / soft-discarded drafts are not usable — createCart instead.
      if (
        !currentQuotationId ||
        currentQuotationId === "optimistic-pending" ||
        discardedQuotesRef.current.has(currentQuotationId)
      ) {
        currentQuotationId = null
      }
      const liveItems = cartRef.current?.items ?? []

      const adoptQuotationId = (id: string) => {
        if (discardedQuotesRef.current.has(id) && user.customerId) {
          discardedQuotesRef.current.delete(id)
          writeDiscardedQuotes(user.customerId, discardedQuotesRef.current)
        }
        setQuotationIdSynced(id)
      }

      try {
        if (currentQuotationId && liveItems.length === 0) {
          await clearEmptyQuotationState()
          currentQuotationId = null
        }

        if (!currentQuotationId) {
          const response = await createCart({ items: validatedItems }, user)
          const wrapped = response as typeof response & {
            message?: {
              quotation_id?: { name?: string }
              quotation?: GetFullCartResponse["cart"] | null
            }
            quotation?: GetFullCartResponse["cart"] | null
          }
          const quotationIdValue =
            response.quotation_id?.name ??
            wrapped.message?.quotation_id?.name
          if (!quotationIdValue) {
            throw new Error(
              typeof response.message === "string" && response.message.trim()
                ? response.message.trim()
                : "Could not create cart for this customer."
            )
          }
          // Reclaim if ERP reused the soft-discarded open draft.
          const reclaimedDiscarded =
            discardedQuotesRef.current.has(quotationIdValue)
          adoptQuotationId(quotationIdValue)
          if (reclaimedDiscarded) {
            await reconcileReclaimedDraft(quotationIdValue, validatedItems)
            return
          }

          // Prefer quotation payload on create; otherwise fetch. If fetch is empty
          // (common race after create), keep optimistic lines under the real id.
          const fromCreate = normalizeCart(
            wrapped.quotation ?? wrapped.message?.quotation ?? null
          )
          if (fromCreate) {
            await applyCartCaches(
              { ...fromCreate, name: fromCreate.name || quotationIdValue },
              quotationIdValue
            )
          } else {
            const snapshot = await fetchCartSnapshot(quotationIdValue, useFullCartRef.current)
            if (snapshot.cart?.items?.length) {
              await applyCartCaches(snapshot.cart, quotationIdValue)
            } else {
              const optimistic = cartRef.current
              const seeded =
                optimistic && optimistic.items?.length
                  ? {
                      ...optimistic,
                      name: quotationIdValue,
                      items: optimistic.items.map((it) =>
                        String(it.name).startsWith("optimistic-")
                          ? it
                          : it
                      ),
                    }
                  : ({
                      name: quotationIdValue,
                      party_name: user.customerId,
                      company: user.companyName,
                      workflow_state: "Draft",
                      items: validatedItems.map((item) => ({
                        name: `optimistic-${item.item_code}`,
                        item_code: item.item_code,
                        item_name: item.item_code,
                        qty: item.qty,
                        rate: item.rate,
                        amount: item.qty * item.rate,
                        warehouse: item.warehouse,
                        uom: item.uom || "Units",
                        discount_percentage: 0,
                        discount_amount: 0,
                        item_group: "",
                        price_list_rate: item.rate,
                      })),
                      total: validatedItems.reduce(
                        (sum, it) => sum + it.qty * it.rate,
                        0
                      ),
                      grand_total: validatedItems.reduce(
                        (sum, it) => sum + it.qty * it.rate,
                        0
                      ),
                      total_taxes_and_charges: 0,
                    } as GetFullCartResponse["cart"])
              await applyCartCaches(seeded, quotationIdValue)
              scheduleRevalidate()
            }
          }
          return
        }

        const toAdd: CartItem[] = []
        const toBump: {
          item_id: string
          qty: number
          rate: number
          uom?: string
          warehouse: string
        }[] = []

        for (const item of validatedItems) {
          const existing = findCartLineByItemCode(liveItems, item.item_code)
          const isOptimistic =
            !!existing && String(existing.name).startsWith("optimistic-")
          // Optimistic UI already applied this batch onto cartRef, so absolute
          // qty on the line is the target — do not add item.qty again.
          if (existing && !isOptimistic) {
            toBump.push({
              item_id: existing.name,
              qty: existing.qty || item.qty,
              rate: item.rate,
              uom: item.uom,
              warehouse: item.warehouse,
            })
          } else if (existing && isOptimistic) {
            toAdd.push({
              ...item,
              qty: existing.qty || item.qty,
            })
          } else {
            toAdd.push(item)
          }
        }

        let lastResponse: unknown = null
        if (toAdd.length) {
          try {
            lastResponse = await modifyCart(
              toAdd.length === 1
                ? {
                    quotation_id: currentQuotationId,
                    add_item: toAdd[0],
                  }
                : {
                    quotation_id: currentQuotationId,
                    add_items: toAdd,
                  },
              user
            )
          } catch (modifyErr) {
            // Any other failure would leave a second open quotation behind.
            if (!isQuotationGone(modifyErr)) throw modifyErr
            console.warn(
              "[Cart Context] modifyCart add failed; creating a new cart:",
              modifyErr
            )
            // Keep optimistic lines on screen — clearEmpty would flash an empty cart.
            currentQuotationId = null
            setQuotationIdSynced(null)
            const response = await createCart({ items: validatedItems }, user)
            const wrapped = response as typeof response & {
              message?: {
                quotation_id?: { name?: string }
                quotation?: GetFullCartResponse["cart"] | null
              }
              quotation?: GetFullCartResponse["cart"] | null
            }
            const quotationIdValue =
              response.quotation_id?.name ??
              wrapped.message?.quotation_id?.name
            if (!quotationIdValue) {
              throw modifyErr instanceof Error
                ? modifyErr
                : new Error("Could not add item to cart.")
            }
            const reclaimedDiscarded =
              discardedQuotesRef.current.has(quotationIdValue)
            adoptQuotationId(quotationIdValue)
            if (reclaimedDiscarded) {
              await reconcileReclaimedDraft(quotationIdValue, validatedItems)
              return
            }
            const fromCreate = normalizeCart(
              wrapped.quotation ?? wrapped.message?.quotation ?? null
            )
            if (fromCreate) {
              await applyCartCaches(
                { ...fromCreate, name: fromCreate.name || quotationIdValue },
                quotationIdValue
              )
            } else {
              const snapshot = await fetchCartSnapshot(
                quotationIdValue,
                useFullCartRef.current
              )
              if (snapshot.cart?.items?.length) {
                await applyCartCaches(snapshot.cart, quotationIdValue)
              } else {
                const optimistic = cartRef.current
                await applyCartCaches(
                  optimistic?.items?.length
                    ? { ...optimistic, name: quotationIdValue }
                    : ({
                        name: quotationIdValue,
                        party_name: user.customerId,
                        company: user.companyName,
                        workflow_state: "Draft",
                        items: validatedItems.map((item) => ({
                          name: `optimistic-${item.item_code}`,
                          item_code: item.item_code,
                          item_name: item.item_code,
                          qty: item.qty,
                          rate: item.rate,
                          amount: item.qty * item.rate,
                          warehouse: item.warehouse,
                          uom: item.uom || "Units",
                          discount_percentage: 0,
                          discount_amount: 0,
                          item_group: "",
                          price_list_rate: item.rate,
                        })),
                        total: validatedItems.reduce(
                          (sum, it) => sum + it.qty * it.rate,
                          0
                        ),
                        grand_total: validatedItems.reduce(
                          (sum, it) => sum + it.qty * it.rate,
                          0
                        ),
                        total_taxes_and_charges: 0,
                      } as GetFullCartResponse["cart"]),
                  quotationIdValue
                )
                scheduleRevalidate()
              }
            }
            return
          }
        }

        for (const bump of toBump) {
          lastResponse = await modifyCart(
            {
              quotation_id: currentQuotationId,
              update_item: bump,
            },
            user
          )
        }

        if (lastResponse) {
          await applyModifyResponseOrRevalidate(lastResponse)
        } else {
          scheduleRevalidate()
        }
      } catch (err) {
        console.error("[Cart Context] Failed to add items:", err)
        await revalidateAfterModify()
        throw err
      }
    },
    [
      user,
      clearEmptyQuotationState,
      setQuotationIdSynced,
      revalidateAfterModify,
      applyModifyResponseOrRevalidate,
      applyCartCaches,
      fetchCartSnapshot,
      scheduleRevalidate,
      reconcileReclaimedDraft,
    ]
  )

  const flushPendingAdds = useCallback(() => {
    coalesceTimerRef.current = null
    const batch = pendingAddsRef.current
    pendingAddsRef.current = null
    if (!batch?.items.length) return

    const items = mergeCartItems(batch.items)
    void enqueue(async () => {
      try {
        await executeAddItems(items)
        batch.waiters.forEach((w) => w.resolve())
      } catch (err) {
        batch.waiters.forEach((w) => w.reject(err))
      }
    })
  }, [enqueue, executeAddItems])

  const itemsAddedListenersRef = useRef(new Set<ItemsAddedListener>())

  const subscribeToItemsAdded = useCallback((listener: ItemsAddedListener) => {
    itemsAddedListenersRef.current.add(listener)
    return () => {
      itemsAddedListenersRef.current.delete(listener)
    }
  }, [])

  const hasCartItem = useCallback(
    (itemCode: string) => Boolean(findCartLineByItemCode(cartRef.current?.items, itemCode)),
    []
  )

  const addItems = useCallback(
    async (items: CartItem[], options?: AddItemsOptions) => {
      if (!user) throw new Error("User not authenticated")
      if (!items.length) return

      const validatedItems: CartItem[] = items.map((item) => {
        if (!item.rate || item.rate <= 0) {
          throw new Error(
            `Invalid rate for item ${item.item_code}. Rate must be greater than 0.`
          )
        }
        return {
          ...item,
          qty: item.qty || 1,
          uom: item.uom || "Units",
          warehouse: item.warehouse || user.defaultWarehouse,
        }
      })

      const itemCodes = validatedItems.map((item) => item.item_code)
      const notifyAdded = () => {
        if (options?.silent) return
        itemsAddedListenersRef.current.forEach((listener) => listener(itemCodes))
      }

      // Instant UI. While browsing, keep the change local and sync when cart opens.
      applyOptimisticAdds(validatedItems)
      if (!useFullCartRef.current) {
        markCartDirty(itemCodes)
        notifyAdded()
        return
      }

      await new Promise<void>((resolve, reject) => {
        if (!pendingAddsRef.current) {
          pendingAddsRef.current = { items: [], waiters: [] }
        }
        pendingAddsRef.current.items.push(...validatedItems)
        pendingAddsRef.current.waiters.push({ resolve, reject })
        if (coalesceTimerRef.current) clearTimeout(coalesceTimerRef.current)
        coalesceTimerRef.current = setTimeout(flushPendingAdds, 70)
      })
      notifyAdded()
    },
    [user, applyOptimisticAdds, flushPendingAdds, markCartDirty]
  )

  const addItem = useCallback(
    async (item: CartItem) => addItems([item]),
    [addItems]
  )

  const updateItem = useCallback(
    async (itemId: string, updates: Partial<CartItem>) => {
      if (!user) throw new Error("User not authenticated")

      // An unsaved line has no server id, so it can only be changed locally.
      const unsaved = cartDirtyRef.current && itemId.startsWith("optimistic-")
      if (!useFullCartRef.current || unsaved) {
        const currentCart = cartRef.current
        const line =
          currentCart?.items?.find((item) => item.name === itemId) ||
          currentCart?.items?.find(
            (item) =>
              normalizeItemCode(item.item_code) === normalizeItemCode(itemId)
          )
        if (!currentCart || !line) throw new Error("Cart not found")
        const optimisticItems = currentCart.items.map((item) =>
          item.name === line.name
            ? {
                ...item,
                ...updates,
                ...(updates.rate != null && updates.rate !== item.rate
                  ? { client_rate: true }
                  : {}),
                amount: (updates.qty ?? item.qty) * (updates.rate ?? item.rate ?? 0),
              }
            : item
        )
        const optimisticCart = {
          ...currentCart,
          items: optimisticItems,
          ...localCartTotals(optimisticItems),
        }
        cartRef.current = optimisticCart
        markCartDirty([line.item_code])
        await applyCartCaches(optimisticCart, currentCart.name)
        return
      }

      return enqueue(async () => {
        const currentQuotationId = quotationIdRef.current || cartRef.current?.name
        if (!currentQuotationId) throw new Error("Cart not found")

        try {
          const currentCart = cartRef.current
          const before = currentCart?.items?.find((it) => it.name === itemId)
          if (currentCart?.items) {
            const optimisticItems = currentCart.items.map((it) =>
              it.name === itemId
                ? {
                    ...it,
                    ...updates,
                    amount:
                      (updates.qty ?? it.qty) * (it.rate || 0),
                  }
                : it
            )
            const optimisticCart = { ...currentCart, items: optimisticItems }
            cartRef.current = optimisticCart
            await Promise.all([
              globalMutate(
                ["cart", user.customerId, currentQuotationId, false],
                { cart: optimisticCart },
                { revalidate: false }
              ),
              globalMutate(
                ["cart", user.customerId, currentQuotationId, true],
                { cart: optimisticCart },
                { revalidate: false }
              ),
            ])
          }

          // The server prices a quantity change; a rate goes only with a reprice.
          const serverUpdates = before
            ? lineUpdateForSync(before, {
                ...before,
                ...updates,
                client_rate: updates.rate != null,
              })
            : updates
          if (!serverUpdates) return
          const response = await modifyCart(
            {
              quotation_id: currentQuotationId,
              update_item: { item_id: itemId, ...serverUpdates },
            },
            user
          )

          await applyModifyResponseOrRevalidate(response)
        } catch (err) {
          console.error("Failed to update item:", err)
          await revalidateAfterModify()
          throw err
        }
      })
    },
    [
      enqueue,
      revalidateAfterModify,
      applyModifyResponseOrRevalidate,
      user,
      globalMutate,
      markCartDirty,
      applyCartCaches,
    ]
  )

  const removeItem = useCallback(
    async (itemId: string) => {
      if (!user) throw new Error("User not authenticated")

      const unsaved = cartDirtyRef.current && itemId.startsWith("optimistic-")
      if (!useFullCartRef.current || unsaved) {
        const currentCart = cartRef.current
        const line =
          currentCart?.items?.find((item) => item.name === itemId) ||
          currentCart?.items?.find(
            (item) =>
              normalizeItemCode(item.item_code) === normalizeItemCode(itemId)
          )
        if (!currentCart || !line) throw new Error("Cart not found")
        const remaining = currentCart.items.filter((item) => item.name !== line.name)
        const nextCart = remaining.length
          ? { ...currentCart, items: remaining, ...localCartTotals(remaining) }
          : null
        cartRef.current = nextCart
        markCartDirty([line.item_code])
        await applyCartCaches(nextCart, nextCart?.name ?? currentCart.name)
        return
      }

      return enqueue(async () => {
        const currentQuotationId = quotationIdRef.current || cartRef.current?.name
        if (!currentQuotationId) throw new Error("Cart not found")

        const currentCart = cartRef.current
        // Keep a copy so a failed last-line delete never leaves “Your cart is empty”.
        const snapshotBefore =
          currentCart && currentCart.items?.length
            ? {
                ...currentCart,
                items: currentCart.items.map((it) => ({ ...it })),
              }
            : null
        const remainingBefore = (currentCart?.items || []).filter(
          (it) => it.name !== itemId
        )
        const removingLastLine = remainingBefore.length === 0

        const restoreSnapshot = async () => {
          if (!snapshotBefore) {
            await revalidateAfterModify()
            return
          }
          setQuotationIdSynced(currentQuotationId)
          cartRef.current = snapshotBefore
          await applyCartCaches(snapshotBefore, currentQuotationId)
        }

        try {
          // Non-last lines: optimistic remove. Last line clears instantly below.
          if (currentCart?.items && !removingLastLine) {
            const optimisticCart = {
              ...currentCart,
              items: remainingBefore,
            }
            cartRef.current = optimisticCart
            await Promise.all([
              globalMutate(
                ["cart", user.customerId, currentQuotationId, false],
                { cart: optimisticCart },
                { revalidate: false }
              ),
              globalMutate(
                ["cart", user.customerId, currentQuotationId, true],
                { cart: optimisticCart },
                { revalidate: false }
              ),
            ])
          }

          if (removingLastLine) {
            // Clear the UI first. Last-line delete often 417s, so the draft is
            // also ignored locally if the server still holds that line.
            if (user.customerId) {
              discardedQuotesRef.current.add(currentQuotationId)
              writeDiscardedQuotes(user.customerId, discardedQuotesRef.current)
            }
            await clearEmptyQuotationState()
            try {
              await modifyCart(
                {
                  quotation_id: currentQuotationId,
                  delete_item: { item_id: itemId },
                },
                user
              )
            } catch (err) {
              console.warn(
                "[Cart Context] Last-line delete failed; draft stays ignored:",
                err
              )
            }
            return
          }

          const deleteResponse = await modifyCart(
            {
              quotation_id: currentQuotationId,
              delete_item: { item_id: itemId },
            },
            user
          )

          await applyModifyResponseOrRevalidate(deleteResponse)

          if ((cartRef.current?.items?.length ?? 0) === 0) {
            await clearEmptyQuotationState()
          }
        } catch (err) {
          console.error("Failed to remove item:", err)
          if (isQuotationGone(err)) {
            dropDeadQuotation()
            return
          }
          await restoreSnapshot()
          throw err instanceof Error
            ? err
            : new Error("Could not remove item from cart.")
        }
      })
    },
    [
      dropDeadQuotation,
      enqueue,
      revalidateAfterModify,
      applyModifyResponseOrRevalidate,
      applyCartCaches,
      clearEmptyQuotationState,
      setQuotationIdSynced,
      user,
      globalMutate,
      markCartDirty,
    ]
  )

  const clearCartItems = useCallback(async () => {
    if (!user) throw new Error("User not authenticated")

    // Adds still waiting to be batched must not land after the clear.
    if (coalesceTimerRef.current) clearTimeout(coalesceTimerRef.current)
    coalesceTimerRef.current = null
    pendingAddsRef.current?.waiters.forEach((w) => w.resolve())
    pendingAddsRef.current = null

    return enqueue(async () => {
      const activeId = serverQuotationId(quotationIdRef.current || cartRef.current?.name)
      let lines = [...(cartRef.current?.items || [])]
      // With unsaved changes the screen can differ from what the server holds.
      if (cartDirtyRef.current && activeId) {
        try {
          const res = (await getCart(activeId, user.customerId, user)) as GetCartResponse & {
            message?: { cart?: GetCartResponse["cart"] }
          }
          const serverLines = (res?.message?.cart ?? res?.cart)?.items ?? []
          const known = new Set(lines.map((line) => line.name))
          lines = [...lines, ...serverLines.filter((line) => !known.has(line.name))]
        } catch (err) {
          console.warn("[Cart Context] Clear could not read the server cart:", err)
        }
      }
      clearCartDirty()
      const currentQuotationId = activeId
      if (!currentQuotationId || !lines.length) {
        await clearEmptyQuotationState()
        return
      }

      // Hide the draft before any delete. A refetch between line deletes was
      // putting the first removed SKU back, so Clear cart finished with 1 item.
      if (user.customerId) {
        discardedQuotesRef.current.add(currentQuotationId)
        writeDiscardedQuotes(user.customerId, discardedQuotesRef.current)
      }
      await clearEmptyQuotationState()

      const failed = await deleteCartLines(
        lines
          .map((line) => line.name)
          .filter((id) => id && !String(id).startsWith("optimistic-")),
        (id) =>
          modifyCart({ quotation_id: currentQuotationId, delete_item: { item_id: id } }, user)
      )
      if (failed) {
        throw new Error(
          "The server did not remove every item, so some may come back. Please try again later."
        )
      }
    })
  }, [enqueue, clearEmptyQuotationState, clearCartDirty, user])

  const updateCart = useCallback(
    async (updates: Record<string, any>) => {
      if (!user) throw new Error("User not authenticated")

      return enqueue(async () => {
        if (cartDirtyRef.current) await saveLocalCartRef.current()
        const currentQuotationId = quotationIdRef.current || cartRef.current?.name
        if (
          !currentQuotationId ||
          currentQuotationId === "optimistic-pending" ||
          discardedQuotesRef.current.has(currentQuotationId)
        ) {
          // Soft-discarded / optimistic shell — placeOrder recreates a real draft.
          return
        }

        try {
          const response = await modifyCart(
            { quotation_id: currentQuotationId, update_parent: updates },
            user
          )
          await applyModifyResponseOrRevalidate(response)
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err ?? "")
          if (/not found|does not exist|invalid quotation/i.test(msg)) {
            if (user.customerId) {
              discardedQuotesRef.current.add(currentQuotationId)
              writeDiscardedQuotes(user.customerId, discardedQuotesRef.current)
            }
            return
          }
          throw err
        }
      })
    },
    [enqueue, applyModifyResponseOrRevalidate, user]
  )

  const submitQuotation = useCallback(
    async (params?: { signature_base64?: string; order_quote_logic?: SubmitCartParams["order_quote_logic"] }) => {
      if (!user) throw new Error("User not authenticated")

      return enqueue(async () => {
        if (cartDirtyRef.current) await saveLocalCartRef.current()
        const currentQuotationId = quotationIdRef.current || cartRef.current?.name
        if (!currentQuotationId) throw new Error("Cart not found")

        const itemCount = cartRef.current?.items?.length ?? 0
        if (itemCount === 0) {
          throw new Error("Your cart is empty. Add items before submitting.")
        }

        try {
          await submitCart(
            {
              quotation_id: currentQuotationId,
              signature_base64: params?.signature_base64,
              order_quote_logic: params?.order_quote_logic,
            },
            user
          )

          await resetCartCaches()
        } catch (error) {
          console.error("[Cart Context] Failed to submit quotation:", error)
          throw error
        }
      })
    },
    [enqueue, resetCartCaches, user]
  )

  const placeOrder = useCallback(
    async (
      params: Omit<CreateSalesOrderFromCartParams, "quotation_id"> & { note?: string }
    ) => {
      if (!user) throw new Error("User not authenticated")

      return enqueue(async () => {
        if (cartDirtyRef.current) await saveLocalCartRef.current()
        const itemCount = cartRef.current?.items?.length ?? 0
        if (itemCount === 0) {
          throw new Error("Your cart is empty. Add items before placing an order.")
        }

        const lines = (cartRef.current?.items || []).map((it) => ({
          item_code: it.item_code,
          qty: it.qty || 1,
          rate: it.rate || 0,
          uom: it.uom || "Units",
          warehouse: it.warehouse || user.defaultWarehouse,
        }))

        const resolveQuotationId = async (): Promise<string> => {
          const qid = quotationIdRef.current || cartRef.current?.name || null
          if (
            !qid ||
            qid === "optimistic-pending" ||
            discardedQuotesRef.current.has(qid)
          ) {
            const response = await createCart({ items: lines }, user)
            const wrapped = response as typeof response & {
              message?: { quotation_id?: { name?: string } }
            }
            const created =
              response.quotation_id?.name ??
              wrapped.message?.quotation_id?.name
            if (!created) {
              throw new Error("Could not create cart for this customer.")
            }
            const reclaimedDiscarded = discardedQuotesRef.current.has(created)
            if (reclaimedDiscarded && user.customerId) {
              discardedQuotesRef.current.delete(created)
              writeDiscardedQuotes(user.customerId, discardedQuotesRef.current)
            }
            setQuotationIdSynced(created)
            if (reclaimedDiscarded) {
              await reconcileReclaimedDraft(created, lines)
              return created
            }
            const seeded = {
              ...(cartRef.current || ({} as GetFullCartResponse["cart"])),
              name: created,
              items: cartRef.current?.items || [],
            } as GetFullCartResponse["cart"]
            await applyCartCaches(seeded, created)
            return created
          }
          return qid
        }

        const savedNote = cartRef.current?.custom_quotation_detail_notes ?? ""
        const { note, ...orderParams } = params
        // Saved onto whichever quotation is ordered, including a rebuilt one.
        const saveNote = async (id: string, previous: string) => {
          if (note === undefined || note === previous) return
          await modifyCart(
            { quotation_id: id, update_parent: { custom_quotation_detail_notes: note } },
            user
          )
        }

        try {
          const quotationIdValue = await resolveQuotationId()
          try {
            await saveNote(quotationIdValue, savedNote)
            await createSalesOrderFromCart(
              { ...orderParams, quotation_id: quotationIdValue },
              user
            )
          } catch (firstErr) {
            if (!isQuotationGone(firstErr)) throw firstErr
            // Rebuilding from the old lines could order an emptied cart, or order twice.
            dropDeadQuotation()
            const open = await fetchCartSnapshot(null, true)
            await applyCartCaches(open.cart)
            throw new Error(
              "This cart was emptied or already ordered. Check your cart before ordering again."
            )
          }

          await resetCartCaches()
          // Orders list uses SWR with revalidateOnFocus:false — force a fresh fetch.
          if (user.customerId) {
            await globalMutate(
              (key) =>
                Array.isArray(key) &&
                key[0] === "salesPersonOrders" &&
                key[1] === user.customerId,
              undefined,
              { revalidate: true }
            )
          }
        } catch (error) {
          console.error("[Cart Context] Failed to place order:", error)
          throw error
        }
      })
    },
    [
      dropDeadQuotation, fetchCartSnapshot,
      enqueue,
      resetCartCaches,
      applyCartCaches,
      setQuotationIdSynced,
      globalMutate,
      user,
      reconcileReclaimedDraft,
    ]
  )

  const clearCart = useCallback(() => {
    clearCartDirty()
    void resetCartCaches()
  }, [clearCartDirty, resetCartCaches])

  // Prefer SWR data; if a key-flip after createCart briefly returns null while
  // cartRef still has lines, keep showing those lines (Move to cart / empty cart).
  // Never surface a soft-discarded quotation (last-line remove).
  const rawCartForUi = cartDirtyRef.current
    ? cartRef.current
    : data?.cart?.items?.length
      ? data.cart
      : cartRef.current?.items?.length
        ? cartRef.current
        : data?.cart ?? null
  const cartForUi =
    rawCartForUi?.name && discardedQuotesRef.current.has(rawCartForUi.name)
      ? null
      : rawCartForUi

  const contextValue = useMemo(
    () => ({
      cart: cartForUi,
      isLoading: isLoading || cartSyncing,
      isValidating,
      error: error as Error | null,
      setUseFullCart,
      addItem,
      addItems,
      subscribeToItemsAdded,
      hasCartItem,
      updateItem,
      removeItem,
      clearCartItems,
      updateCart,
      refreshCart,
      submitQuotation,
      placeOrder,
      clearCart,
      syncError,
      retrySync: refreshCart,
    }),
    [
      syncError,
      cartForUi,
      isLoading,
      cartSyncing,
      isValidating,
      error,
      addItem,
      addItems,
      subscribeToItemsAdded,
      hasCartItem,
      updateItem,
      removeItem,
      clearCartItems,
      updateCart,
      refreshCart,
      submitQuotation,
      placeOrder,
      clearCart,
      setUseFullCart,
    ]
  )

  return (
    <CartContext.Provider value={contextValue}>
      {children}
    </CartContext.Provider>
  )
}

export function useCartContext() {
  const context = useContext(CartContext)
  if (!context) {
    throw new Error("useCartContext must be used within a CartProvider")
  }
  return context
}
