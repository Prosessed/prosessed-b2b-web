"use client"

import {
  createCart,
  createSalesOrderFromCart,
  getCart,
  getFullCart,
  modifyCart,
  submitCart,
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

// Save for later is disabled for this release — localStorage can hide ERP cart lines.
// import { readSavedForLater } from "@/features/cart/saved-for-later"
//
// /** Hide Saved-for-later SKUs still sitting on an ERP draft quotation. */
// const stripSavedForLaterLines = (
//   cart: GetFullCartResponse["cart"] | null,
//   customerId: string | undefined
// ): GetFullCartResponse["cart"] | null => {
//   if (!cart?.items?.length || !customerId) return cart
//   let savedCodes: Set<string>
//   try {
//     savedCodes = new Set(
//       readSavedForLater(customerId)
//         .map((row) => normalizeItemCode(row.item_code))
//         .filter(Boolean)
//     )
//   } catch {
//     return cart
//   }
//   if (!savedCodes.size) return cart
//   const items = cart.items.filter(
//     (it) => !savedCodes.has(normalizeItemCode(it.item_code))
//   )
//   if (!items.length) return null
//   if (items.length === cart.items.length) return cart
//   const total = items.reduce((sum, it) => sum + (Number(it.amount) || 0), 0)
//   return {
//     ...cart,
//     items,
//     total,
//     grand_total: total,
//   }
// }

/** Merge rapid taps of the same SKU into one line (sum qty). */
const mergeCartItems = (items: CartItem[]): CartItem[] => {
  const map = new Map<string, CartItem>()
  for (const item of items) {
    const key = normalizeItemCode(item.item_code)
    if (!key) continue
    const prev = map.get(key)
    if (prev) {
      map.set(key, { ...prev, qty: (prev.qty || 0) + (item.qty || 0) })
    } else {
      map.set(key, { ...item })
    }
  }
  return Array.from(map.values())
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
  addItems: (items: CartItem[]) => Promise<void>
  updateItem: (itemId: string, updates: Partial<CartItem>) => Promise<void>
  removeItem: (itemId: string) => Promise<void>
  updateCart: (updates: Record<string, any>) => Promise<void>
  refreshCart: () => Promise<void>
  submitQuotation: (params?: { signature_base64?: string; order_quote_logic?: SubmitCartParams["order_quote_logic"] }) => Promise<void>
  placeOrder: (params: Omit<CreateSalesOrderFromCartParams, "quotation_id">) => Promise<void>
  clearCart: () => void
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

export function CartProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const [quotationId, setQuotationId] = useState<string | null>(null)
  const [useFullCart, setUseFullCart] = useState(false)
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
  const useFullCartRef = useRef(useFullCart)
  useFullCartRef.current = useFullCart

  useEffect(() => {
    discardedQuotesRef.current = user?.customerId
      ? readDiscardedQuotes(user.customerId)
      : new Set()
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
    const run = mutationQueueRef.current.then(async () => {
      if (revalidateTimerRef.current) {
        clearTimeout(revalidateTimerRef.current)
        revalidateTimerRef.current = null
      }
      mutationDepthRef.current += 1
      try {
        return await task()
      } finally {
        mutationDepthRef.current = Math.max(0, mutationDepthRef.current - 1)
      }
    }, async () => {
      if (revalidateTimerRef.current) {
        clearTimeout(revalidateTimerRef.current)
        revalidateTimerRef.current = null
      }
      mutationDepthRef.current += 1
      try {
        return await task()
      } finally {
        mutationDepthRef.current = Math.max(0, mutationDepthRef.current - 1)
      }
    })
    mutationQueueRef.current = run.then(
      () => undefined,
      () => undefined
    )
    return run
  }, [])

  const { mutate: globalMutate } = useSWRConfig()

  const { data, error, isLoading, isValidating, mutate } = useSWR<{
    cart: GetFullCartResponse["cart"] | null
  }>(
    user ? ["cart", user.customerId, quotationId, useFullCart] : null,
    async () => {
      if (!user) return { cart: null }

      // Mutations (esp. last-line delete) 417 when get_full_cart runs in parallel.
      if (mutationDepthRef.current > 0) {
        return { cart: cartRef.current }
      }

      try {
        if (useFullCart) {
          const response = (await getFullCart(
            quotationId || undefined,
            user.customerId,
            user
          )) as GetFullCartResponse & { message?: { cart?: GetFullCartResponse["cart"] } }
          const cartData = response?.message?.cart ?? response?.cart ?? null
          const normalized = normalizeCart(cartData)
          if (normalized?.name && discardedQuotesRef.current.has(normalized.name)) {
            return { cart: null }
          }
          return { cart: normalized }
        }

        const response = (await getCart(
          quotationId || undefined,
          user.customerId,
          user
        )) as GetCartResponse & { message?: { cart?: GetCartResponse["cart"] } }
        const cartData = response?.message?.cart ?? response?.cart ?? null
        const normalized = normalizeCart(
          cartData as GetFullCartResponse["cart"] | null
        )
        if (normalized?.name && discardedQuotesRef.current.has(normalized.name)) {
          return { cart: null }
        }
        return { cart: normalized }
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
    if (!cartName || discardedQuotesRef.current.has(cartName)) return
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
      // cartRef.current = stripSavedForLaterLines(data.cart, user?.customerId)
      cartRef.current = data.cart
      return
    }
    if (data && data.cart === null) {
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

  const refreshCart = useCallback(async () => {
    await mutate()
  }, [mutate])

  const fetchCartSnapshot = useCallback(
    async (qId: string | null | undefined, full: boolean) => {
      if (!user) return { cart: null as GetFullCartResponse["cart"] | null }
      try {
        if (full) {
          const res = (await getFullCart(
            qId || undefined,
            user.customerId,
            user
          )) as GetFullCartResponse & {
            message?: { cart?: GetFullCartResponse["cart"] }
          }
          return { cart: normalizeCart(res?.message?.cart ?? res?.cart ?? null) }
        }
        const res = (await getCart(
          qId || undefined,
          user.customerId,
          user
        )) as GetCartResponse & {
          message?: { cart?: GetCartResponse["cart"] }
        }
        return {
          cart: normalizeCart(
            (res?.message?.cart ?? res?.cart ?? null) as GetFullCartResponse["cart"] | null
          ),
        }
      } catch (err) {
        console.error("[Cart Context] Cart fetch failed:", err)
        return { cart: cartRef.current }
      }
    },
    [user]
  )

  /**
   * Write a cart snapshot into BOTH useFullCart caches (summary + full keys).
   * Surfaces swap that flag; keeping siblings in sync avoids empty/full mismatch.
   */
  const applyCartCaches = useCallback(
    async (cart: GetFullCartResponse["cart"] | null, qIdOverride?: string | null) => {
      if (!user) return
      const qId =
        qIdOverride !== undefined
          ? qIdOverride
          : cart?.name ?? quotationIdRef.current ?? null
      cartRef.current = cart
      await Promise.all([
        globalMutate(
          ["cart", user.customerId, qId, false],
          { cart },
          { revalidate: false }
        ),
        globalMutate(
          ["cart", user.customerId, qId, true],
          { cart },
          { revalidate: false }
        ),
      ])
    },
    [user, globalMutate]
  )

  /**
   * One cart fetch only (no parallel sibling). Dual fetches after every add
   * were slow and triggered Frappe 417 (Expectation Failed) under burst taps.
   */
  const revalidateAfterModify = useCallback(async () => {
    if (!user) return
    const qId = quotationIdRef.current || cartRef.current?.name || null
    const primary = await fetchCartSnapshot(qId, useFullCartRef.current)
    await applyCartCaches(primary.cart ?? null, qId)
  }, [user, fetchCartSnapshot, applyCartCaches])

  /** Soft refresh after a burst of mutations — never stack parallel cart GETs. */
  const scheduleRevalidate = useCallback(() => {
    if (revalidateTimerRef.current) clearTimeout(revalidateTimerRef.current)
    revalidateTimerRef.current = setTimeout(() => {
      revalidateTimerRef.current = null
      void revalidateAfterModify()
    }, 400)
  }, [revalidateAfterModify])

  /**
   * Prefer modify_cart quotation; otherwise one light get_cart_v2 for line ids.
   * Full-cart refresh (cart page) is debounced so rapid adds don't 417.
   */
  const applyModifyResponseOrRevalidate = useCallback(
    async (response: unknown) => {
      const normalized = normalizeCart(extractQuotation(response))
      if (normalized) {
        if (normalized.name) setQuotationIdSynced(normalized.name)
        await applyCartCaches(normalized)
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
      await applyCartCaches(summary.cart ?? null, qId)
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
      const prev = cartRef.current
      const qId =
        quotationIdRef.current ||
        prev?.name ||
        (prev ? null : "optimistic-pending")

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
                  qty: (it.qty || 0) + (item.qty || 0),
                  rate: item.rate,
                  amount: ((it.qty || 0) + (item.qty || 0)) * item.rate,
                  uom: item.uom || it.uom,
                  warehouse: item.warehouse || it.warehouse,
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
          })
        }
      }
      const total = nextItems.reduce((sum, it) => sum + (Number(it.amount) || 0), 0)
      const nextCart = {
        ...baseCart,
        name: baseCart.name || "optimistic-pending",
        items: nextItems,
        total,
        grand_total: total,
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
          adoptQuotationId(quotationIdValue)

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
            adoptQuotationId(quotationIdValue)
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

  const addItems = useCallback(
    async (items: CartItem[]) => {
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

      // Instant UI, then coalesce rapid taps into one API round-trip.
      applyOptimisticAdds(validatedItems)

      return new Promise<void>((resolve, reject) => {
        if (!pendingAddsRef.current) {
          pendingAddsRef.current = { items: [], waiters: [] }
        }
        pendingAddsRef.current.items.push(...validatedItems)
        pendingAddsRef.current.waiters.push({ resolve, reject })
        if (coalesceTimerRef.current) clearTimeout(coalesceTimerRef.current)
        coalesceTimerRef.current = setTimeout(flushPendingAdds, 70)
      })
    },
    [user, applyOptimisticAdds, flushPendingAdds]
  )

  const addItem = useCallback(
    async (item: CartItem) => addItems([item]),
    [addItems]
  )

  const updateItem = useCallback(
    async (itemId: string, updates: Partial<CartItem>) => {
      if (!user) throw new Error("User not authenticated")

      return enqueue(async () => {
        const currentQuotationId = quotationIdRef.current || cartRef.current?.name
        if (!currentQuotationId) throw new Error("Cart not found")

        try {
          const currentCart = cartRef.current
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

          const response = await modifyCart(
            {
              quotation_id: currentQuotationId,
              update_item: { item_id: itemId, ...updates },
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
    ]
  )

  const removeItem = useCallback(
    async (itemId: string) => {
      if (!user) throw new Error("User not authenticated")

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
            // Instant UI: ignore this draft locally. Do not delete it on the server —
            // a background delete raced with Move to cart and caused “Quotation … not found”.
            if (user.customerId) {
              discardedQuotesRef.current.add(currentQuotationId)
              writeDiscardedQuotes(user.customerId, discardedQuotesRef.current)
            }
            await clearEmptyQuotationState()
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
          await restoreSnapshot()
          throw err instanceof Error
            ? err
            : new Error("Could not remove item from cart.")
        }
      })
    },
    [
      enqueue,
      revalidateAfterModify,
      applyModifyResponseOrRevalidate,
      applyCartCaches,
      clearEmptyQuotationState,
      setQuotationIdSynced,
      user,
      globalMutate,
    ]
  )

  const updateCart = useCallback(
    async (updates: Record<string, any>) => {
      if (!user) throw new Error("User not authenticated")

      return enqueue(async () => {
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
    async (params: Omit<CreateSalesOrderFromCartParams, "quotation_id">) => {
      if (!user) throw new Error("User not authenticated")

      return enqueue(async () => {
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
            if (discardedQuotesRef.current.has(created) && user.customerId) {
              discardedQuotesRef.current.delete(created)
              writeDiscardedQuotes(user.customerId, discardedQuotesRef.current)
            }
            setQuotationIdSynced(created)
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

        const isMissingQuotation = (err: unknown) => {
          const msg = err instanceof Error ? err.message : String(err ?? "")
          return /not found|does not exist|invalid quotation/i.test(msg)
        }

        try {
          let quotationIdValue = await resolveQuotationId()
          try {
            await createSalesOrderFromCart(
              {
                quotation_id: quotationIdValue,
                latitude: params.latitude,
                longitude: params.longitude,
                delivery_date: params.delivery_date,
                custom_order_source: params.custom_order_source,
              },
              user
            )
          } catch (firstErr) {
            if (!isMissingQuotation(firstErr)) throw firstErr
            // Stale/discarded draft — rebuild a fresh quotation from current lines.
            if (user.customerId && quotationIdValue) {
              discardedQuotesRef.current.add(quotationIdValue)
              writeDiscardedQuotes(user.customerId, discardedQuotesRef.current)
            }
            setQuotationIdSynced(null)
            quotationIdValue = await resolveQuotationId()
            await createSalesOrderFromCart(
              {
                quotation_id: quotationIdValue,
                latitude: params.latitude,
                longitude: params.longitude,
                delivery_date: params.delivery_date,
                custom_order_source: params.custom_order_source,
              },
              user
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
      enqueue,
      resetCartCaches,
      applyCartCaches,
      setQuotationIdSynced,
      globalMutate,
      user,
    ]
  )

  const clearCart = useCallback(() => {
    void resetCartCaches()
  }, [resetCartCaches])

  // Prefer SWR data; if a key-flip after createCart briefly returns null while
  // cartRef still has lines, keep showing those lines (Move to cart / empty cart).
  // Never surface a soft-discarded quotation (last-line remove).
  // Save for later is disabled — do not strip SKUs from localStorage.
  const rawCartForUi =
    data?.cart?.items?.length
      ? data.cart
      : cartRef.current?.items?.length
        ? cartRef.current
        : data?.cart ?? null
  // const cartForUi = stripSavedForLaterLines(
  //   rawCartForUi?.name && discardedQuotesRef.current.has(rawCartForUi.name)
  //     ? null
  //     : rawCartForUi,
  //   user?.customerId
  // )
  const cartForUi =
    rawCartForUi?.name && discardedQuotesRef.current.has(rawCartForUi.name)
      ? null
      : rawCartForUi

  const contextValue = useMemo(
    () => ({
      cart: cartForUi,
      isLoading,
      isValidating,
      error: error as Error | null,
      setUseFullCart,
      addItem,
      addItems,
      updateItem,
      removeItem,
      updateCart,
      refreshCart,
      submitQuotation,
      placeOrder,
      clearCart,
    }),
    [
      cartForUi,
      isLoading,
      isValidating,
      error,
      addItem,
      addItems,
      updateItem,
      removeItem,
      updateCart,
      refreshCart,
      submitQuotation,
      placeOrder,
      clearCart,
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
